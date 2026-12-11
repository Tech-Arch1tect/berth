package e2e

import (
	"net/http"
	"net/url"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/schedules"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/pkg/response"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type scheduleAPIFixture struct {
	app     *TestApp
	admin   *e2etesting.HTTPClient
	first   *server.Server
	second  *server.Server
	owner   *e2etesting.HTTPClient
	watcher *e2etesting.HTTPClient
	partial *e2etesting.HTTPClient
	ownerID uint
	watchID uint
}

func setupScheduleAPIFixture(t *testing.T, prefix string) scheduleAPIFixture {
	t.Helper()
	app := SetupTestApp(t)
	app.Graph.SchedulesRunner.Stop()
	admin := &e2etesting.TestUser{Username: prefix + "-admin", Email: prefix + "-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	_, first := app.CreateTestServerWithAgent(t, prefix+"-first")
	_, second := app.CreateTestServerWithAgent(t, prefix+"-second")

	user := func(name string, perms []string, serverIDs ...uint) (uint, *e2etesting.HTTPClient) {
		fixture := setupDoubleScopeFixture(t, app, adminClient, prefix+"-"+name, perms[0], serverIDs[0])
		for _, perm := range perms[1:] {
			grantStackPermission(t, adminClient, fixture.roleID, serverIDs[0], perm)
		}
		for _, serverID := range serverIDs[1:] {
			if perms[0] != permnames.StacksRead {
				grantStackPermission(t, adminClient, fixture.roleID, serverID, permnames.StacksRead)
			}
			for _, perm := range perms {
				grantStackPermission(t, adminClient, fixture.roleID, serverID, perm)
			}
		}
		return fixture.userID, app.HTTPClient.WithBearerToken(fixture.userJWT)
	}
	full := []string{permnames.StacksRead, permnames.StacksManage, permnames.SchedulesManage}
	ownerID, ownerClient := user("owner", full, first.ID, second.ID)
	watchID, watcherClient := user("watcher", []string{permnames.SchedulesManage}, first.ID, second.ID)
	_, partialClient := user("partial", full, first.ID)

	return scheduleAPIFixture{
		app: app, admin: adminClient, first: first, second: second,
		owner: ownerClient, watcher: watcherClient, partial: partialClient,
		ownerID: ownerID, watchID: watchID,
	}
}

func (f scheduleAPIFixture) jobRequest(serverIDs ...uint) map[string]any {
	return map[string]any{
		"name":            "patch core",
		"stack_name":      "core",
		"server_ids":      serverIDs,
		"cron_expression": "0 3 * * 0",
		"timezone":        "Europe/London",
		"window_end":      "05:00",
		"settle_seconds":  10,
		"timeout_seconds": 180,
	}
}

func (f scheduleAPIFixture) createJob(t *testing.T) schedules.JobInfo {
	t.Helper()
	resp, err := f.owner.Post("/api/v1/schedules", f.jobRequest(f.first.ID, f.second.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var created response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&created))
	return created.Data
}

func listJobs(t *testing.T, client *e2etesting.HTTPClient) []schedules.JobInfo {
	t.Helper()
	resp, err := client.Get("/api/v1/schedules")
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var list response.Response[[]schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&list))
	return list.Data
}

func TestScheduledJobCreateRecordsTheOwnerAndRolloutOrder(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-create")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	resp, err := f.owner.Post("/api/v1/schedules", f.jobRequest(f.second.ID, f.first.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var created response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&created))
	job := created.Data

	assert.Equal(t, f.ownerID, job.Owner.ID)
	assert.Equal(t, "sapi-create-owner", job.Owner.Username)
	assert.Equal(t, []schedules.JobServerInfo{
		{ServerID: f.second.ID, ServerName: "sapi-create-second"},
		{ServerID: f.first.ID, ServerName: "sapi-create-first"},
	}, job.Servers)
	assert.True(t, job.CanEdit)
	assert.Nil(t, job.PausedAt)
	require.Len(t, job.NextRuns, 3)
	for _, run := range job.NextRuns {
		assert.True(t, run.After(time.Now()))
		assert.Equal(t, time.Sunday, run.In(mustLondon(t)).Weekday())
		assert.Equal(t, 3, run.In(mustLondon(t)).Hour())
	}

	var audited int64
	require.NoError(t, f.app.DB.Model(&security.SecurityAuditLog{}).
		Where("event_type = ? AND target_id = ? AND actor_user_id = ?", security.EventScheduledJobCreated, job.ID, f.ownerID).
		Count(&audited).Error)
	assert.Equal(t, int64(1), audited)
}

func mustLondon(t *testing.T) *time.Location {
	t.Helper()
	london, err := time.LoadLocation("Europe/London")
	require.NoError(t, err)
	return london
}

func TestScheduledJobCreateNeedsEveryPermissionOnEveryServer(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-deny")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	cases := []struct {
		name   string
		client *e2etesting.HTTPClient
	}{
		{"missing permissions on the second server", f.partial},
		{"schedules.manage without stacks.manage", f.watcher},
	}
	for _, tc := range cases {
		resp, err := tc.client.Post("/api/v1/schedules", f.jobRequest(f.first.ID, f.second.ID))
		require.NoError(t, err)
		assert.Equal(t, http.StatusForbidden, resp.StatusCode, tc.name+": "+resp.GetString())
	}
	resp, err := f.owner.Post("/api/v1/schedules", f.jobRequest(f.first.ID, 99999))
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, "an unknown server is refused like one without access")

	var jobs int64
	require.NoError(t, f.app.DB.Model(&schedules.Job{}).Count(&jobs).Error)
	assert.Zero(t, jobs)
}

func TestScheduledJobCreateRejectsInvalidSettings(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-invalid")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryValidation, e2etesting.ValueMedium)

	cases := []struct {
		name   string
		change func(map[string]any)
	}{
		{"cron with six fields", func(r map[string]any) { r["cron_expression"] = "0 0 3 * * *" }},
		{"cron that never matches", func(r map[string]any) { r["cron_expression"] = "0 0 31 2 *" }},
		{"unknown timezone", func(r map[string]any) { r["timezone"] = "Mars/Olympus" }},
		{"bad window end", func(r map[string]any) { r["window_end"] = "25:00" }},
		{"no servers", func(r map[string]any) { r["server_ids"] = []uint{} }},
		{"duplicate server", func(r map[string]any) { r["server_ids"] = []uint{f.first.ID, f.first.ID} }},
		{"timeout too short", func(r map[string]any) { r["timeout_seconds"] = 5 }},
		{"negative settle", func(r map[string]any) { r["settle_seconds"] = -1 }},
		{"invalid stack name", func(r map[string]any) { r["stack_name"] = "../etc" }},
		{"no name", func(r map[string]any) { r["name"] = "" }},
	}
	for _, tc := range cases {
		request := f.jobRequest(f.first.ID, f.second.ID)
		tc.change(request)
		resp, err := f.owner.Post("/api/v1/schedules", request)
		require.NoError(t, err)
		assert.Equal(t, http.StatusBadRequest, resp.StatusCode, tc.name+": "+resp.GetString())
	}
}

func TestScheduledJobVisibility(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-visible")
	job := f.createJob(t)
	TagTest(t, "GET", "/api/v1/schedules", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "GET", "/api/v1/schedules/:id", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	for name, client := range map[string]*e2etesting.HTTPClient{"owner": f.owner, "admin": f.admin} {
		jobs := listJobs(t, client)
		require.Len(t, jobs, 1, name)
		assert.Equal(t, job.ID, jobs[0].ID, name)
		assert.True(t, jobs[0].CanEdit, name)
	}

	watched := listJobs(t, f.watcher)
	require.Len(t, watched, 1, "schedules.manage on every server of the job shows it")
	assert.False(t, watched[0].CanEdit)

	assert.Empty(t, listJobs(t, f.partial), "schedules.manage on only some of the job's servers hides it")
	resp, err := f.partial.Get("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())
	resp, err = f.partial.Post("/api/v1/schedules/"+Itoa(job.ID)+"/pause", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())
}

func TestScheduledJobOthersCanPauseButOnlyOwnerOrAdminCanChange(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-pause")
	job := f.createJob(t)
	TagTest(t, "POST", "/api/v1/schedules/:id/pause", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "POST", "/api/v1/schedules/:id/resume", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
	TagTest(t, "PUT", "/api/v1/schedules/:id", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	resp, err := f.watcher.Post("/api/v1/schedules/"+Itoa(job.ID)+"/pause", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var paused response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&paused))
	require.NotNil(t, paused.Data.PausedAt)
	require.NotNil(t, paused.Data.PausedBy)
	assert.Equal(t, f.watchID, paused.Data.PausedBy.ID)
	assert.Empty(t, paused.Data.NextRuns)

	resp, err = f.watcher.Put("/api/v1/schedules/"+Itoa(job.ID), f.jobRequest(f.first.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())
	resp, err = f.watcher.Delete("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())

	resp, err = f.owner.Put("/api/v1/schedules/"+Itoa(job.ID), f.jobRequest(f.first.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var changed response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&changed))
	assert.NotNil(t, changed.Data.PausedAt, "changing a paused job keeps it paused")
	assert.Equal(t, []schedules.JobServerInfo{{ServerID: f.first.ID, ServerName: "sapi-pause-first"}}, changed.Data.Servers)
	assert.Empty(t, changed.Data.NextRuns)

	resp, err = f.admin.Post("/api/v1/schedules/"+Itoa(job.ID)+"/resume", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var resumed response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&resumed))
	assert.Nil(t, resumed.Data.PausedAt)
	assert.Nil(t, resumed.Data.PausedBy)
	require.Len(t, resumed.Data.NextRuns, 3)
	assert.True(t, resumed.Data.NextRuns[0].After(time.Now()))
	assert.Equal(t, f.ownerID, resumed.Data.Owner.ID, "an administrator's change does not take over the job")
}

func TestScheduledJobRunNowAndResumeNeedEveryPermissionOnEveryServer(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-operate")
	job := f.createJob(t)
	TagTest(t, "POST", "/api/v1/schedules/:id/runs", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "POST", "/api/v1/schedules/:id/resume", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	path := "/api/v1/schedules/" + Itoa(job.ID)

	for name, client := range map[string]*e2etesting.HTTPClient{"owner": f.owner, "admin": f.admin} {
		jobs := listJobs(t, client)
		require.Len(t, jobs, 1, name)
		assert.True(t, jobs[0].CanOperate, name)
	}
	watched := listJobs(t, f.watcher)
	require.Len(t, watched, 1)
	assert.False(t, watched[0].CanOperate, "schedules.manage alone does not allow running the job")

	resp, err := f.watcher.Post(path+"/runs", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())
	resp, err = f.partial.Post(path+"/runs", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())
	var runs int64
	require.NoError(t, f.app.DB.Model(&schedules.Run{}).Where("job_id = ?", job.ID).Count(&runs).Error)
	assert.Zero(t, runs, "a refused request starts no run")

	resp, err = f.watcher.Post(path+"/pause", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	resp, err = f.watcher.Post(path+"/resume", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())
	var stored schedules.Job
	require.NoError(t, f.app.DB.First(&stored, job.ID).Error)
	assert.NotNil(t, stored.PausedAt, "a refused resume leaves the job paused")

	running := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: schedules.RunRunning}
	require.NoError(t, f.app.DB.Create(&running).Error)
	resp, err = f.owner.Post(path+"/runs", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusConflict, resp.StatusCode, resp.GetString())
}

func TestScheduledJobDeleteIsRefusedWhileARunIsGoing(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-delete")
	job := f.createJob(t)
	TagTest(t, "DELETE", "/api/v1/schedules/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	run := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: schedules.RunRunning}
	require.NoError(t, f.app.DB.Create(&run).Error)
	resp, err := f.owner.Delete("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusConflict, resp.StatusCode, resp.GetString())

	require.NoError(t, f.app.DB.Model(&run).Update("outcome", schedules.RunSucceeded).Error)
	resp, err = f.owner.Delete("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	resp, err = f.owner.Get("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode)
}

func TestScheduledJobRunDetailShowsEachServer(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-run")
	job := f.createJob(t)
	other := f.createJob(t)
	TagTest(t, "GET", "/api/v1/schedules/:id/runs/:runid", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)

	pullID, upID := uint(11), uint(12)
	finished := time.Now()
	run := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), FinishedAt: &finished, Outcome: schedules.RunFailed, Reason: "up: operation failed with exit code 1", Targets: []schedules.RunTarget{
		{ServerID: f.first.ID, Position: 0, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", PullOperationLogID: &pullID, UpOperationLogID: &upID},
		{ServerID: f.second.ID, Position: 1, State: schedules.TargetNotReached},
	}}
	require.NoError(t, f.app.DB.Create(&run).Error)

	resp, err := f.watcher.Get("/api/v1/schedules/" + Itoa(job.ID) + "/runs/" + Itoa(run.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var detail response.Response[schedules.JobRunDetail]
	require.NoError(t, resp.GetJSON(&detail))
	assert.Equal(t, schedules.RunFailed, detail.Data.Outcome)
	assert.Equal(t, []schedules.JobRunTargetInfo{
		{ServerID: f.first.ID, ServerName: "sapi-run-first", Position: 0, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", PullOperationLogID: &pullID, UpOperationLogID: &upID},
		{ServerID: f.second.ID, ServerName: "sapi-run-second", Position: 1, State: schedules.TargetNotReached},
	}, detail.Data.Targets)

	resp, err = f.owner.Get("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	var jobDetail response.Response[schedules.JobDetail]
	require.NoError(t, resp.GetJSON(&jobDetail))
	require.Len(t, jobDetail.Data.RecentRuns, 1)
	assert.Equal(t, run.ID, jobDetail.Data.RecentRuns[0].ID)
	require.NotNil(t, jobDetail.Data.LastRun)
	assert.Equal(t, schedules.RunFailed, jobDetail.Data.LastRun.Outcome)

	resp, err = f.owner.Get("/api/v1/schedules/" + Itoa(other.ID) + "/runs/" + Itoa(run.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, "a run is only reachable through its own job")
}

func TestScheduledJobNextRunsPreview(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-preview")
	TagTest(t, "GET", "/api/v1/schedules/next-runs", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)

	query := url.Values{"cron_expression": {"30 2 * * *"}, "timezone": {"Europe/London"}}
	resp, err := f.watcher.Get("/api/v1/schedules/next-runs?" + query.Encode())
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var preview response.Response[schedules.NextRunsData]
	require.NoError(t, resp.GetJSON(&preview))
	require.Len(t, preview.Data.NextRuns, 5)
	for i, run := range preview.Data.NextRuns {
		local := run.In(mustLondon(t))
		assert.Equal(t, 2, local.Hour())
		assert.Equal(t, 30, local.Minute())
		if i > 0 {
			assert.True(t, run.After(preview.Data.NextRuns[i-1]))
		}
	}

	query.Set("cron_expression", "0 0 31 2 *")
	resp, err = f.watcher.Get("/api/v1/schedules/next-runs?" + query.Encode())
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, resp.StatusCode)
	assert.Contains(t, resp.GetString(), "never matches")
}
