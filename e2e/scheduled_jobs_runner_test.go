package e2e

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/schedules"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/stack"
	"berth/internal/domain/user"
	"berth/internal/pkg/response"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

type scheduleCalls struct {
	mu    sync.Mutex
	calls []string
}

func (c *scheduleCalls) add(call string) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.calls = append(c.calls, call)
}

func (c *scheduleCalls) list() []string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return append([]string(nil), c.calls...)
}

type scheduleAgent struct {
	name   string
	server *server.Server

	mu           sync.Mutex
	upExitCode   int
	upIncomplete bool
	onUp         func()
	details      func() []stack.Container
}

func healthyContainers() []stack.Container {
	return []stack.Container{{Name: "core-web-1", State: "running", Started: "2026-12-10T03:00:00Z", Health: &stack.HealthStatus{Status: "healthy"}}}
}

func newScheduleAgent(t *testing.T, app *TestApp, name string, calls *scheduleCalls) *scheduleAgent {
	t.Helper()
	mockAgent, srv := app.CreateTestServerWithAgent(t, name)
	agent := &scheduleAgent{name: name, server: srv, details: healthyContainers}

	mockAgent.RegisterHandler("/api/stacks/core/operations", func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		var body struct {
			Command string `json:"command"`
		}
		_ = json.Unmarshal(raw, &body)
		calls.add(name + ":" + body.Command)
		agent.mu.Lock()
		onUp := agent.onUp
		agent.mu.Unlock()
		if body.Command == "up" && onUp != nil {
			onUp()
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"operationId":"%s-%s"}`, name, body.Command)
	})
	for _, command := range []string{"pull", "up"} {
		mockAgent.RegisterHandler("/api/operations/"+name+"-"+command+"/stream", func(w http.ResponseWriter, r *http.Request) {
			agent.mu.Lock()
			exitCode, incomplete := 0, false
			if command == "up" {
				exitCode, incomplete = agent.upExitCode, agent.upIncomplete
			}
			agent.mu.Unlock()
			w.Header().Set("Content-Type", "text/event-stream")
			w.WriteHeader(http.StatusOK)
			now := time.Now().UTC().Format(time.RFC3339Nano)
			frames := []string{fmt.Sprintf(`{"type":"stdout","data":"%s","timestamp":"%s"}`, command, now)}
			if !incomplete {
				frames = append(frames, fmt.Sprintf(`{"type":"complete","success":%t,"exitCode":%d,"timestamp":"%s"}`, exitCode == 0, exitCode, now))
			}
			mockAgent.StreamFrames(w, r, frames...)
		})
	}
	mockAgent.RegisterHandler("/api/stacks/core", func(w http.ResponseWriter, r *http.Request) {
		agent.mu.Lock()
		containers := agent.details()
		agent.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(stack.StackDetails{Name: "core", Services: []stack.ComposeService{{Name: "web", Containers: containers}}})
	})
	return agent
}

func (a *scheduleAgent) set(change func(*scheduleAgent)) {
	a.mu.Lock()
	defer a.mu.Unlock()
	change(a)
}

type scheduleFixture struct {
	app     *TestApp
	adminID uint
	calls   *scheduleCalls
	first   *scheduleAgent
	second  *scheduleAgent
}

func setupScheduleFixture(t *testing.T, prefix string) scheduleFixture {
	t.Helper()
	f := setupScheduleFixtureWithRunner(t, prefix)
	f.app.Graph.SchedulesRunner.Stop()
	return f
}

func setupScheduleFixtureWithRunner(t *testing.T, prefix string) scheduleFixture {
	t.Helper()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: prefix + "-admin", Email: prefix + "-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	calls := &scheduleCalls{}
	return scheduleFixture{
		app:     app,
		adminID: admin.ID,
		calls:   calls,
		first:   newScheduleAgent(t, app, prefix+"-first", calls),
		second:  newScheduleAgent(t, app, prefix+"-second", calls),
	}
}

func (f scheduleFixture) insertJob(t *testing.T, ownerID uint, change func(*schedules.Job)) schedules.Job {
	t.Helper()
	due := time.Now().Add(-10 * time.Second).UTC().Truncate(time.Second)
	job := schedules.Job{
		OwnerUserID:    ownerID,
		Name:           "patch core",
		StackName:      "core",
		CronExpression: "0 3 * * *",
		Timezone:       "Europe/London",
		SettleSeconds:  0,
		TimeoutSeconds: 5,
		NextRunAt:      &due,
		Servers: []schedules.JobServer{
			{ServerID: f.first.server.ID, Position: 0},
			{ServerID: f.second.server.ID, Position: 1},
		},
	}
	if change != nil {
		change(&job)
	}
	require.NoError(t, f.app.DB.Create(&job).Error)
	return job
}

func (f scheduleFixture) runDue(t *testing.T) {
	t.Helper()
	f.app.Graph.SchedulesRunner.RunDue(context.Background(), time.Now())
}

func (f scheduleFixture) runs(t *testing.T, jobID uint) []schedules.Run {
	t.Helper()
	var runs []schedules.Run
	require.NoError(t, f.app.DB.
		Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Where("job_id = ?", jobID).Order("id").Find(&runs).Error)
	return runs
}

func (f scheduleFixture) onlyRun(t *testing.T, jobID uint) schedules.Run {
	t.Helper()
	runs := f.runs(t, jobID)
	require.Len(t, runs, 1)
	require.NotNil(t, runs[0].FinishedAt, "a finished run records when it finished")
	return runs[0]
}

func (f scheduleFixture) waitForFinishedRun(t *testing.T, jobID uint) schedules.Run {
	t.Helper()
	require.Eventually(t, func() bool {
		var unfinished int64
		err := f.app.DB.Model(&schedules.Run{}).Where("job_id = ? AND finished_at IS NULL", jobID).Count(&unfinished).Error
		return err == nil && unfinished == 0
	}, 10*time.Second, 50*time.Millisecond)
	return f.onlyRun(t, jobID)
}

func targetStateList(run schedules.Run) []string {
	states := make([]string, 0, len(run.Targets))
	for _, target := range run.Targets {
		states = append(states, target.State)
	}
	return states
}

func TestScheduledJobUpdatesEachServerInOrder(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-order")
	job := f.insertJob(t, f.adminID, nil)

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunSucceeded, run.Outcome)
	assert.Equal(t, []string{schedules.TargetSucceeded, schedules.TargetSucceeded}, targetStateList(run))
	assert.Equal(t, []string{
		f.first.name + ":pull", f.first.name + ":up",
		f.second.name + ":pull", f.second.name + ":up",
	}, f.calls.list())
	for _, target := range run.Targets {
		require.NotNil(t, target.PullOperationLogID)
		require.NotNil(t, target.UpOperationLogID)
		var commands []string
		require.NoError(t, f.app.DB.Table("operation_logs").
			Where("id IN ?", []uint{*target.PullOperationLogID, *target.UpOperationLogID}).
			Where("user_id = ? AND server_id = ? AND stack_name = ? AND success = ?", f.adminID, target.ServerID, "core", true).
			Order("id").Pluck("command", &commands).Error)
		assert.Equal(t, []string{"pull", "up"}, commands, "each step is a completed operation recorded as the owner")
	}

	var stored schedules.Job
	require.NoError(t, f.app.DB.First(&stored, job.ID).Error)
	require.NotNil(t, stored.NextRunAt)
	assert.True(t, stored.NextRunAt.After(time.Now()), "the next run moves past the run that just happened")

	f.runDue(t)
	assert.Len(t, f.runs(t, job.ID), 1, "a job runs once per scheduled time")
}

func TestScheduledJobStopsAtTheFirstFailedServer(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name       string
		breakAgent func(*scheduleAgent)
		reason     string
	}{
		{"up exits non-zero", func(a *scheduleAgent) { a.upExitCode = 1 }, "up: operation failed with exit code 1"},
		{"up never completes", func(a *scheduleAgent) { a.upIncomplete = true }, "up: operation did not report completion"},
		{"container unhealthy", func(a *scheduleAgent) {
			a.details = func() []stack.Container {
				return []stack.Container{{Name: "core-web-1", State: "running", Started: "2026-12-10T03:00:00Z", Health: &stack.HealthStatus{Status: "unhealthy"}}}
			}
		}, "container core-web-1 is unhealthy"},
		{"container exited", func(a *scheduleAgent) {
			a.details = func() []stack.Container {
				return []stack.Container{{Name: "core-web-1", State: "exited"}}
			}
		}, "container core-web-1 is exited"},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, fmt.Sprintf("sched-fail-%d", i))
			f.first.set(tc.breakAgent)
			job := f.insertJob(t, f.adminID, nil)

			f.runDue(t)

			run := f.onlyRun(t, job.ID)
			assert.Equal(t, schedules.RunFailed, run.Outcome)
			assert.Equal(t, tc.reason, run.Reason)
			assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetNotReached}, targetStateList(run))
			assert.Equal(t, tc.reason, run.Targets[0].Reason)
			assert.Equal(t, []string{f.first.name + ":pull", f.first.name + ":up"}, f.calls.list(), "the second server is never touched")
		})
	}
}

func TestScheduledJobFailsAContainerThatKeepsRestarting(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-restart")
	restarts := 0
	f.first.set(func(a *scheduleAgent) {
		a.details = func() []stack.Container {
			restarts++
			return []stack.Container{{Name: "core-web-1", State: "running", Started: fmt.Sprintf("2026-12-10T03:00:%02dZ", restarts)}}
		}
	})
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
		j.SettleSeconds = 1
		j.TimeoutSeconds = 3
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "not settled within 3 seconds: container core-web-1 has not been running for 1s without a restart", run.Reason)
	assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetNotReached}, targetStateList(run))
}

func TestScheduledJobSkipsServersTheOwnerCanNoLongerUpdate(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-perm")
	adminClient := f.app.SessionHelper.SimulateLogin(t, f.app.AuthHelper, "sched-perm-admin", "password123")
	owner := setupDoubleScopeFixture(t, f.app, adminClient, "sched-perm-owner", permnames.StacksManage, f.first.server.ID)
	grantStackPermission(t, adminClient, owner.roleID, f.second.server.ID, permnames.StacksRead)
	grantStackPermission(t, adminClient, owner.roleID, f.second.server.ID, permnames.StacksManage)
	grantStackPermission(t, adminClient, owner.roleID, f.second.server.ID, permnames.SchedulesManage)
	job := f.insertJob(t, owner.userID, nil)

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunPartial, run.Outcome)
	assert.Equal(t, []string{schedules.TargetSkipped, schedules.TargetSucceeded}, targetStateList(run))
	assert.Equal(t, "the owner no longer has permission to update this stack", run.Targets[0].Reason)
	assert.Equal(t, []string{f.second.name + ":pull", f.second.name + ":up"}, f.calls.list(), "without schedules.manage the first server is not touched")
}

func TestScheduledJobRunNowUsesTheCallersPermissionsAndKeepsTheJobPaused(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixtureWithRunner(t, "sched-now")
	TagTest(t, "POST", "/api/v1/schedules/:id/runs", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
	adminClient := f.app.SessionHelper.SimulateLogin(t, f.app.AuthHelper, "sched-now-admin", "password123")
	owner := setupDoubleScopeFixture(t, f.app, adminClient, "sched-now-owner", permnames.StacksManage, f.first.server.ID)
	for _, perm := range []string{permnames.StacksRead, permnames.StacksManage, permnames.SchedulesManage} {
		grantStackPermission(t, adminClient, owner.roleID, f.second.server.ID, perm)
	}
	operator := setupDoubleScopeFixture(t, f.app, adminClient, "sched-now-operator", permnames.StacksRead, f.first.server.ID)
	for _, perm := range []string{permnames.StacksManage, permnames.SchedulesManage} {
		grantStackPermission(t, adminClient, operator.roleID, f.first.server.ID, perm)
	}
	for _, perm := range []string{permnames.StacksRead, permnames.StacksManage, permnames.SchedulesManage} {
		grantStackPermission(t, adminClient, operator.roleID, f.second.server.ID, perm)
	}
	pausedAt := time.Now().Add(-time.Hour).UTC().Truncate(time.Second)
	job := f.insertJob(t, owner.userID, func(j *schedules.Job) {
		j.NextRunAt = nil
		j.PausedAt = &pausedAt
		j.PausedByUserID = &owner.userID
	})

	resp, err := f.app.HTTPClient.WithBearerToken(operator.userJWT).Post("/api/v1/schedules/"+Itoa(job.ID)+"/runs", nil)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var started response.Response[schedules.JobRunSummary]
	require.NoError(t, resp.GetJSON(&started))
	require.NotNil(t, started.Data.TriggeredBy)
	assert.Equal(t, schedules.UserRef{ID: operator.userID, Username: "sched-now-operator"}, *started.Data.TriggeredBy)

	run := f.waitForFinishedRun(t, job.ID)
	assert.Equal(t, schedules.RunSucceeded, run.Outcome, run.Reason)
	assert.Equal(t, []string{schedules.TargetSucceeded, schedules.TargetSucceeded}, targetStateList(run), "the owner cannot update the first server, the caller can")
	assert.Equal(t, []string{
		f.first.name + ":pull", f.first.name + ":up",
		f.second.name + ":pull", f.second.name + ":up",
	}, f.calls.list())
	for _, target := range run.Targets {
		require.NotNil(t, target.PullOperationLogID)
		require.NotNil(t, target.UpOperationLogID)
		var recorded int64
		require.NoError(t, f.app.DB.Table("operation_logs").
			Where("id IN ? AND user_id = ?", []uint{*target.PullOperationLogID, *target.UpOperationLogID}, operator.userID).
			Count(&recorded).Error)
		assert.Equal(t, int64(2), recorded, "each step is recorded as the user who started the run")
	}

	var stored schedules.Job
	require.NoError(t, f.app.DB.First(&stored, job.ID).Error)
	assert.NotNil(t, stored.PausedAt, "running a paused job does not resume it")
	assert.Nil(t, stored.NextRunAt)

	var audited int64
	require.NoError(t, f.app.DB.Model(&security.SecurityAuditLog{}).
		Where("event_type = ? AND target_id = ? AND actor_user_id = ?", security.EventScheduledJobRunStarted, job.ID, operator.userID).
		Count(&audited).Error)
	assert.Equal(t, int64(1), audited)
}

func TestScheduledJobOfADeletedOwnerFailsWithoutTouchingServers(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-owner")
	gone := &e2etesting.TestUser{Username: "sched-owner-gone", Email: "sched-owner-gone@example.com", Password: "password123"}
	f.app.CreateAdminTestUser(t, gone)
	job := f.insertJob(t, gone.ID, nil)
	var owner user.User
	require.NoError(t, f.app.DB.First(&owner, gone.ID).Error)
	require.NoError(t, f.app.DB.Delete(&owner).Error)

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "the job's owner could not be loaded", run.Reason)
	assert.Equal(t, []string{schedules.TargetNotReached, schedules.TargetNotReached}, targetStateList(run))
	assert.Empty(t, f.calls.list())
}

func TestScheduledJobPausedDuringARunStopsBeforeTheNextServer(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-pause")
	var job schedules.Job
	f.first.set(func(a *scheduleAgent) {
		a.onUp = func() {
			assert.NoError(t, f.app.DB.Model(&schedules.Job{}).Where("id = ?", job.ID).Update("paused_at", time.Now()).Error)
		}
	})
	job = f.insertJob(t, f.adminID, nil)

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunStopped, run.Outcome)
	assert.Equal(t, []string{schedules.TargetSucceeded, schedules.TargetNotReached}, targetStateList(run))
	assert.Equal(t, []string{f.first.name + ":pull", f.first.name + ":up"}, f.calls.list())
}

func TestScheduledJobThatIsPausedIsNotRun(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-paused")
	pausedAt := time.Now()
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) { j.PausedAt = &pausedAt })

	f.runDue(t)

	assert.Empty(t, f.runs(t, job.ID))
	assert.Empty(t, f.calls.list())
}

func TestScheduledJobLateRunsAreMissedUnlessTheWindowIsStillOpen(t *testing.T) {
	t.Parallel()
	london, err := time.LoadLocation("Europe/London")
	require.NoError(t, err)
	threeHoursAgo := time.Now().Add(-3 * time.Hour).UTC().Truncate(time.Second)
	clock := func(offset time.Duration) string { return time.Now().Add(offset).In(london).Format("15:04") }

	cases := []struct {
		name      string
		windowEnd string
		outcome   string
		calls     int
	}{
		{"no window", "", schedules.RunMissed, 0},
		{"window already ended", clock(-time.Hour), schedules.RunMissed, 0},
		{"window still open", clock(time.Hour), schedules.RunSucceeded, 4},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, fmt.Sprintf("sched-late-%d", i))
			job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
				j.NextRunAt = &threeHoursAgo
				j.WindowEnd = tc.windowEnd
			})

			f.runDue(t)

			run := f.onlyRun(t, job.ID)
			assert.Equal(t, tc.outcome, run.Outcome)
			assert.True(t, run.ScheduledFor.Equal(threeHoursAgo), "the run records the time it was scheduled for")
			assert.Len(t, f.calls.list(), tc.calls)
		})
	}
}

func TestScheduledJobDueWhileThePreviousRunIsGoingIsSkipped(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-overlap")
	job := f.insertJob(t, f.adminID, nil)
	require.NoError(t, f.app.DB.Create(&schedules.Run{JobID: job.ID, ScheduledFor: time.Now().Add(-time.Hour), StartedAt: time.Now().Add(-time.Hour), Outcome: schedules.RunRunning}).Error)

	f.runDue(t)

	runs := f.runs(t, job.ID)
	require.Len(t, runs, 2)
	assert.Equal(t, schedules.RunSkipped, runs[1].Outcome)
	assert.Equal(t, "the previous run was still going", runs[1].Reason)
	assert.Empty(t, f.calls.list())
}
