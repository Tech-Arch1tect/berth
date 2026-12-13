package e2e

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"berth/internal/domain/notifications"
	"berth/internal/domain/schedules"
	"berth/internal/pkg/response"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type webhookReceiver struct {
	*httptest.Server
	mu       sync.Mutex
	status   int
	location string
	bodies   []notifications.Message
	headers  []http.Header
}

func newWebhookReceiver(t *testing.T, status int) *webhookReceiver {
	t.Helper()
	r := &webhookReceiver{status: status}
	r.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		body, _ := io.ReadAll(req.Body)
		var message notifications.Message
		_ = json.Unmarshal(body, &message)
		r.mu.Lock()
		r.bodies = append(r.bodies, message)
		r.headers = append(r.headers, req.Header.Clone())
		status, location := r.status, r.location
		r.mu.Unlock()
		if location != "" {
			w.Header().Set("Location", location)
		}
		w.WriteHeader(status)
	}))
	t.Cleanup(r.Close)
	return r
}

func (r *webhookReceiver) received() []notifications.Message {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]notifications.Message(nil), r.bodies...)
}

func createDestination(t *testing.T, f scheduleFixture, req notifications.DestinationRequest) notifications.DestinationInfo {
	t.Helper()
	require.NoError(t, req.ValidateForCreate())
	created, err := f.app.Graph.NotificationsSvc.Create(context.Background(), req, f.adminID)
	require.NoError(t, err)
	return *created
}

func (f scheduleFixture) waitForNotifications() {
	f.app.Graph.SchedulesRunner.Stop()
}

func (f scheduleFixture) runNotifications(t *testing.T, runID uint) []schedules.RunNotification {
	t.Helper()
	var records []schedules.RunNotification
	require.NoError(t, f.app.DB.Where("run_id = ?", runID).Order("id").Find(&records).Error)
	return records
}

func TestScheduledJobFailureNotifiesItsWebhookAndEmailDestinations(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "notify-fail")
	receiver := newWebhookReceiver(t, http.StatusNoContent)
	hook := createDestination(t, f, notifications.DestinationRequest{Name: "ops hook", Kind: notifications.KindWebhook, WebhookURL: receiver.URL + "/hook/secret-path"})
	mail := createDestination(t, f, notifications.DestinationRequest{Name: "ops mail", Kind: notifications.KindEmail, EmailAddresses: []string{"ops@example.com", "oncall@example.com"}})
	f.first.set(func(a *scheduleAgent) { a.exitCodes["up"] = 1 })
	job := f.insertJob(t, f.adminID, func(job *schedules.Job) {
		job.NotifyOn = schedules.NotifyFailures
		job.Destinations = []schedules.JobDestination{{DestinationID: hook.ID}, {DestinationID: mail.ID}}
	})

	f.runDue(t)
	f.waitForNotifications()

	run := f.onlyRun(t, job.ID)
	require.Equal(t, schedules.RunFailed, run.Outcome)
	messages := receiver.received()
	require.Len(t, messages, 1)
	message := messages[0]
	assert.Equal(t, notifications.EventRunFinished, message.Event)
	assert.Equal(t, "patch core", message.JobName)
	assert.Equal(t, "core", message.StackName)
	assert.Equal(t, schedules.RunFailed, message.Outcome)
	assert.Equal(t, run.ID, message.RunID)
	assert.Equal(t, f.first.server.Name, message.Server)
	assert.Equal(t, "Recreate containers (up)", message.Step)
	assert.Contains(t, message.Reason, "exit code 1")
	assert.Equal(t, "application/json", receiver.headers[0].Get("Content-Type"))

	sent := f.app.Mail.ByTemplate("schedule_notification")
	require.Len(t, sent, 1)
	assert.Equal(t, []string{"ops@example.com", "oncall@example.com"}, sent[0].To)
	assert.Equal(t, "Berth: patch core failed", sent[0].Subject)

	records := f.runNotifications(t, run.ID)
	require.Len(t, records, 2)
	for _, record := range records {
		assert.Equal(t, notifications.DeliverySent, record.State, record.DestinationName)
	}
}

func TestScheduledJobSuccessNotifiesOnlyJobsThatAskForEveryRun(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		notifyOn string
		expected int
	}{
		{schedules.NotifyFailures, 0},
		{schedules.NotifyEveryRun, 1},
	} {
		t.Run(tc.notifyOn, func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, "notify-ok-"+strings.ReplaceAll(tc.notifyOn, "_", "-"))
			receiver := newWebhookReceiver(t, http.StatusOK)
			hook := createDestination(t, f, notifications.DestinationRequest{Name: "ops hook", Kind: notifications.KindWebhook, WebhookURL: receiver.URL})
			job := f.insertJob(t, f.adminID, func(job *schedules.Job) {
				job.NotifyOn = tc.notifyOn
				job.Destinations = []schedules.JobDestination{{DestinationID: hook.ID}}
			})

			f.runDue(t)
			f.waitForNotifications()

			run := f.onlyRun(t, job.ID)
			require.Equal(t, schedules.RunSucceeded, run.Outcome)
			assert.Len(t, receiver.received(), tc.expected)
			assert.Len(t, f.runNotifications(t, run.ID), tc.expected)
		})
	}
}

func TestScheduledJobRecordsAWebhookThatRefusesOrRedirects(t *testing.T) {
	t.Parallel()
	redirectTarget := newWebhookReceiver(t, http.StatusOK)
	cases := []struct {
		name     string
		status   int
		location string
		reason   string
	}{
		{"server error", http.StatusInternalServerError, "", "the webhook answered with status 500"},
		{"redirect", http.StatusFound, redirectTarget.URL, "the webhook answered with a redirect (status 302), which is not followed"},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := setupScheduleFixture(t, "notify-refuse-"+Itoa(uint(i)))
			receiver := newWebhookReceiver(t, tc.status)
			receiver.location = tc.location
			hook := createDestination(t, f, notifications.DestinationRequest{Name: "ops hook", Kind: notifications.KindWebhook, WebhookURL: receiver.URL})
			f.first.set(func(a *scheduleAgent) { a.exitCodes["pull"] = 1 })
			job := f.insertJob(t, f.adminID, func(job *schedules.Job) {
				job.Destinations = []schedules.JobDestination{{DestinationID: hook.ID}}
			})

			f.runDue(t)
			f.waitForNotifications()

			run := f.onlyRun(t, job.ID)
			records := f.runNotifications(t, run.ID)
			require.Len(t, records, 1)
			assert.Equal(t, notifications.DeliveryFailed, records[0].State)
			assert.Equal(t, tc.reason, records[0].Reason)
			assert.Equal(t, "ops hook", records[0].DestinationName)
		})
	}
	assert.Empty(t, redirectTarget.received(), "a redirect is never followed")
}

func TestScheduledJobPausingItselfNotifiesItsDestinations(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "notify-pause")
	receiver := newWebhookReceiver(t, http.StatusOK)
	hook := createDestination(t, f, notifications.DestinationRequest{Name: "ops hook", Kind: notifications.KindWebhook, WebhookURL: receiver.URL})
	job := f.insertJob(t, f.adminID, func(job *schedules.Job) {
		job.Timezone = "Not/AZone"
		job.Destinations = []schedules.JobDestination{{DestinationID: hook.ID}}
	})

	f.runDue(t)
	f.waitForNotifications()

	messages := receiver.received()
	require.Len(t, messages, 1)
	assert.Equal(t, notifications.EventJobPaused, messages[0].Event)
	assert.Equal(t, job.ID, messages[0].JobID)
	assert.Contains(t, messages[0].Reason, "its schedule can no longer be used")
}

type destinationFixture struct {
	scheduleAPIFixture
}

func (f destinationFixture) create(t *testing.T, body map[string]any) (int, string) {
	t.Helper()
	resp, err := f.admin.Post("/api/v1/admin/notification-destinations", body)
	require.NoError(t, err)
	return resp.StatusCode, resp.GetString()
}

func TestNotificationDestinationsNeverReturnTheWebhookURL(t *testing.T) {
	t.Parallel()
	f := destinationFixture{setupScheduleAPIFixture(t, "dest-secret")}
	const secret = "hook-secret-9f3c"

	status, body := f.create(t, map[string]any{"name": "ops hook", "kind": "webhook", "webhook_url": "https://hooks.example/" + secret})
	require.Equal(t, http.StatusCreated, status, body)
	assert.NotContains(t, body, secret)
	var created response.Response[notifications.DestinationInfo]
	require.NoError(t, json.Unmarshal([]byte(body), &created))

	var stored notifications.Destination
	require.NoError(t, f.app.DB.First(&stored, created.Data.ID).Error)
	assert.NotContains(t, stored.WebhookURL, secret, "the webhook URL is stored encrypted")

	renamed, err := f.admin.Put("/api/v1/admin/notification-destinations/"+Itoa(created.Data.ID), map[string]any{"name": "ops alerts", "kind": "webhook"})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, renamed.StatusCode, renamed.GetString())
	var kept notifications.Destination
	require.NoError(t, f.app.DB.First(&kept, created.Data.ID).Error)
	assert.Equal(t, stored.WebhookURL, kept.WebhookURL, "an update without a webhook URL keeps the current one")

	for _, client := range []struct {
		name string
		path string
		get  func(string) (int, string)
	}{
		{"admin list", "/api/v1/admin/notification-destinations", func(p string) (int, string) { r, _ := f.admin.Get(p); return r.StatusCode, r.GetString() }},
		{"options as admin", "/api/v1/notification-destinations", func(p string) (int, string) { r, _ := f.admin.Get(p); return r.StatusCode, r.GetString() }},
		{"options as owner", "/api/v1/notification-destinations", func(p string) (int, string) { r, _ := f.owner.Get(p); return r.StatusCode, r.GetString() }},
	} {
		status, body := client.get(client.path)
		require.Equal(t, http.StatusOK, status, client.name)
		assert.NotContains(t, body, secret, client.name)
		assert.NotContains(t, body, "hooks.example", client.name)
		assert.Contains(t, body, "ops alerts", client.name)
	}
}

func TestNotificationDestinationOptionsHideEmailAddressesFromNonAdmins(t *testing.T) {
	t.Parallel()
	f := destinationFixture{setupScheduleAPIFixture(t, "dest-hide")}
	status, body := f.create(t, map[string]any{"name": "ops mail", "kind": "email", "email_addresses": []string{"ops@example.com"}})
	require.Equal(t, http.StatusCreated, status, body)

	options, err := f.owner.Get("/api/v1/notification-destinations")
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, options.StatusCode)
	var listed response.Response[[]map[string]any]
	require.NoError(t, options.GetJSON(&listed))
	require.Len(t, listed.Data, 1)
	assert.Equal(t, map[string]any{"id": listed.Data[0]["id"], "name": "ops mail", "kind": "email"}, listed.Data[0])

	for _, request := range []func() (int, error){
		func() (int, error) {
			r, err := f.owner.Get("/api/v1/admin/notification-destinations")
			return r.StatusCode, err
		},
		func() (int, error) {
			r, err := f.owner.Post("/api/v1/admin/notification-destinations", map[string]any{"name": "x", "kind": "email", "email_addresses": []string{"x@example.com"}})
			return r.StatusCode, err
		},
		func() (int, error) {
			r, err := f.owner.Post("/api/v1/admin/notification-destinations/1/test", nil)
			return r.StatusCode, err
		},
		func() (int, error) {
			r, err := f.owner.Delete("/api/v1/admin/notification-destinations/1")
			return r.StatusCode, err
		},
	} {
		status, err := request()
		require.NoError(t, err)
		assert.Equal(t, http.StatusForbidden, status)
	}
}

func TestNotificationDestinationValidation(t *testing.T) {
	t.Parallel()
	f := destinationFixture{setupScheduleAPIFixture(t, "dest-valid")}
	status, body := f.create(t, map[string]any{"name": "ops", "kind": "email", "email_addresses": []string{"ops@example.com"}})
	require.Equal(t, http.StatusCreated, status, body)
	var created response.Response[notifications.DestinationInfo]
	require.NoError(t, json.Unmarshal([]byte(body), &created))

	cases := []struct {
		name   string
		body   map[string]any
		status int
	}{
		{"duplicate name", map[string]any{"name": "ops", "kind": "email", "email_addresses": []string{"b@example.com"}}, http.StatusConflict},
		{"bad email", map[string]any{"name": "a", "kind": "email", "email_addresses": []string{"Ops <ops@example.com>"}}, http.StatusBadRequest},
		{"no email", map[string]any{"name": "a", "kind": "email"}, http.StatusBadRequest},
		{"webhook without URL", map[string]any{"name": "a", "kind": "webhook"}, http.StatusBadRequest},
		{"webhook with another scheme", map[string]any{"name": "a", "kind": "webhook", "webhook_url": "file:///etc/passwd"}, http.StatusBadRequest},
		{"webhook with addresses", map[string]any{"name": "a", "kind": "webhook", "webhook_url": "https://h.example", "email_addresses": []string{"a@example.com"}}, http.StatusBadRequest},
		{"unknown kind", map[string]any{"name": "a", "kind": "sms"}, http.StatusBadRequest},
	}
	for _, tc := range cases {
		status, body := f.create(t, tc.body)
		assert.Equal(t, tc.status, status, tc.name+": "+body)
	}

	changed, err := f.admin.Put("/api/v1/admin/notification-destinations/"+Itoa(created.Data.ID), map[string]any{"name": "ops", "kind": "webhook", "webhook_url": "https://h.example"})
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, changed.StatusCode, "the kind cannot change")
}

func TestDeletingADestinationRemovesItFromJobs(t *testing.T) {
	t.Parallel()
	f := destinationFixture{setupScheduleAPIFixture(t, "dest-delete")}
	status, body := f.create(t, map[string]any{"name": "ops", "kind": "email", "email_addresses": []string{"ops@example.com"}})
	require.Equal(t, http.StatusCreated, status, body)
	var destination response.Response[notifications.DestinationInfo]
	require.NoError(t, json.Unmarshal([]byte(body), &destination))

	request := f.jobRequest(f.first.ID)
	request["destination_ids"] = []uint{destination.Data.ID + 1000}
	refused, err := f.owner.Post("/api/v1/schedules", request)
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, refused.StatusCode, "a job cannot name a destination that does not exist")

	request["destination_ids"] = []uint{destination.Data.ID}
	request["notify_on"] = schedules.NotifyEveryRun
	created, err := f.owner.Post("/api/v1/schedules", request)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())
	var job response.Response[schedules.JobInfo]
	require.NoError(t, created.GetJSON(&job))
	assert.Equal(t, schedules.NotifyEveryRun, job.Data.NotifyOn)
	require.Len(t, job.Data.Destinations, 1)
	assert.Equal(t, notifications.DestinationOption{ID: destination.Data.ID, Name: "ops", Kind: "email"}, job.Data.Destinations[0])

	deleted, err := f.admin.Delete("/api/v1/admin/notification-destinations/" + Itoa(destination.Data.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, deleted.StatusCode, deleted.GetString())

	after, err := f.owner.Get("/api/v1/schedules/" + Itoa(job.Data.ID))
	require.NoError(t, err)
	var reread response.Response[schedules.JobInfo]
	require.NoError(t, after.GetJSON(&reread))
	assert.Empty(t, reread.Data.Destinations)
	var links int64
	require.NoError(t, f.app.DB.Model(&schedules.JobDestination{}).Where("job_id = ?", job.Data.ID).Count(&links).Error)
	assert.Zero(t, links, "a destination created later with the same ID never inherits the job")
}

func TestNotificationDestinationTestReportsDelivery(t *testing.T) {
	t.Parallel()
	f := destinationFixture{setupScheduleAPIFixture(t, "dest-test")}
	receiver := newWebhookReceiver(t, http.StatusOK)
	closed := httptest.NewServer(http.NotFoundHandler())
	closedURL := closed.URL
	closed.Close()

	for _, tc := range []struct {
		name   string
		url    string
		state  string
		reason string
	}{
		{"reachable", receiver.URL, notifications.DeliverySent, ""},
		{"unreachable", closedURL, notifications.DeliveryFailed, "the webhook could not be reached"},
	} {
		status, body := f.create(t, map[string]any{"name": tc.name, "kind": "webhook", "webhook_url": tc.url})
		require.Equal(t, http.StatusCreated, status, body)
		var created response.Response[notifications.DestinationInfo]
		require.NoError(t, json.Unmarshal([]byte(body), &created))

		resp, err := f.admin.Post("/api/v1/admin/notification-destinations/"+Itoa(created.Data.ID)+"/test", nil)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
		var delivery response.Response[notifications.Delivery]
		require.NoError(t, resp.GetJSON(&delivery))
		assert.Equal(t, tc.state, delivery.Data.State, tc.name)
		assert.Equal(t, tc.reason, delivery.Data.Reason, tc.name)
	}
	messages := receiver.received()
	require.Len(t, messages, 1)
	assert.Equal(t, notifications.EventTest, messages[0].Event)
}
