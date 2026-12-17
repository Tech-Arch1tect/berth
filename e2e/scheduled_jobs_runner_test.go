package e2e

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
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
	exitCodes    map[string]int
	incomplete   map[string]bool
	delays       map[string]time.Duration
	onUp         func()
	details      func() []stack.Container
	state        string
	services     []string
	detailStatus int
	requests     []agentOperationBody
}

type agentOperationBody struct {
	Command        string   `json:"command"`
	Options        []string `json:"options"`
	Services       []string `json:"services"`
	TimeoutSeconds int      `json:"timeout_seconds"`
}

func healthyContainers() []stack.Container {
	return []stack.Container{{Name: "core-web-1", State: "running", Started: "2026-12-10T03:00:00Z", Health: &stack.HealthStatus{Status: "healthy"}}}
}

func newScheduleAgent(t *testing.T, app *TestApp, name string, calls *scheduleCalls) *scheduleAgent {
	t.Helper()
	mockAgent, srv := app.CreateTestServerWithAgent(t, name)
	agent := &scheduleAgent{
		name: name, server: srv, details: healthyContainers, state: "running", services: []string{"web", "db"},
		exitCodes: map[string]int{}, incomplete: map[string]bool{}, delays: map[string]time.Duration{},
	}

	operationIDs := 0
	for _, stackName := range []string{"core", "edge"} {
		label := name
		if stackName != "core" {
			label += "/" + stackName
		}
		mockAgent.RegisterHandler("/api/stacks/"+stackName+"/operations", func(w http.ResponseWriter, r *http.Request) {
			raw, _ := io.ReadAll(r.Body)
			var body agentOperationBody
			_ = json.Unmarshal(raw, &body)
			key := body.Command
			if body.Command == "exec" {
				key += " " + strings.Join(body.Options, " ")
			}
			calls.add(label + ":" + key)
			agent.mu.Lock()
			agent.requests = append(agent.requests, body)
			operationIDs++
			operationID := fmt.Sprintf("%s-%d", name, operationIDs)
			onUp := agent.onUp
			exitCode, incomplete, delay := agent.exitCodes[key], agent.incomplete[key], agent.delays[key]
			agent.mu.Unlock()
			if body.Command == "up" && onUp != nil {
				onUp()
			}
			mockAgent.RegisterHandler("/api/operations/"+operationID+"/stream", func(w http.ResponseWriter, r *http.Request) {
				time.Sleep(delay)
				w.Header().Set("Content-Type", "text/event-stream")
				w.WriteHeader(http.StatusOK)
				now := time.Now().UTC().Format(time.RFC3339Nano)
				frames := []string{fmt.Sprintf(`{"type":"stdout","data":"%s","timestamp":"%s"}`, body.Command, now)}
				if !incomplete {
					frames = append(frames, fmt.Sprintf(`{"type":"complete","success":%t,"exitCode":%d,"timestamp":"%s"}`, exitCode == 0, exitCode, now))
				}
				mockAgent.StreamFrames(w, r, frames...)
			})
			w.Header().Set("Content-Type", "application/json")
			_, _ = fmt.Fprintf(w, `{"operationId":"%s"}`, operationID)
		})
		mockAgent.RegisterHandler("/api/stacks/"+stackName, func(w http.ResponseWriter, r *http.Request) {
			agent.mu.Lock()
			status, containers, state, names := agent.detailStatus, agent.details(), agent.state, agent.services
			agent.mu.Unlock()
			if status != 0 {
				w.WriteHeader(status)
				return
			}
			services := make([]stack.ComposeService, 0, len(names))
			for i, service := range names {
				if i == 0 {
					services = append(services, stack.ComposeService{Name: service, State: state, Containers: containers})
				} else {
					services = append(services, stack.ComposeService{Name: service, State: "running", Containers: []stack.Container{
						{Name: stackName + "-" + service + "-1", State: "running", Health: &stack.HealthStatus{Status: "healthy"}},
					}})
				}
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(stack.StackDetails{Name: stackName, Services: services})
		})
	}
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
		CronExpression: "0 3 * * *",
		Timezone:       "Europe/London",
		NextRunAt:      &due,
		Targets: []schedules.JobTarget{
			{ServerID: f.first.server.ID, StackName: "core", Position: 0},
			{ServerID: f.second.server.ID, StackName: "core", Position: 1},
		},
	}
	everyTarget(&job,
		schedules.JobStep{Type: schedules.StepPull},
		schedules.JobStep{Type: schedules.StepUp},
		schedules.JobStep{Type: schedules.StepWaitHealthy, TimeoutSeconds: 5},
	)
	if change != nil {
		change(&job)
	}
	require.NoError(t, f.app.DB.Create(&job).Error)
	return job
}

func jobSteps(steps ...schedules.JobStep) []schedules.JobStep {
	steps = slices.Clone(steps)
	for i := range steps {
		steps[i].Position = i
	}
	return steps
}

func everyTarget(job *schedules.Job, steps ...schedules.JobStep) {
	for i := range job.Targets {
		job.Targets[i].Steps = jobSteps(steps...)
	}
}

func stepStates(target schedules.RunTarget) []string {
	states := make([]string, 0, len(target.Steps))
	for _, step := range target.Steps {
		states = append(states, step.State)
	}
	return states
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
		Preload("Targets.Steps", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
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
		assert.Equal(t, []string{schedules.TargetSucceeded, schedules.TargetSucceeded, schedules.TargetSucceeded}, stepStates(target))
		require.NotNil(t, target.Steps[0].OperationLogID)
		require.NotNil(t, target.Steps[1].OperationLogID)
		assert.Nil(t, target.Steps[2].OperationLogID, "the health wait runs no operation")
		var commands []string
		require.NoError(t, f.app.DB.Table("operation_logs").
			Where("id IN ?", []uint{*target.Steps[0].OperationLogID, *target.Steps[1].OperationLogID}).
			Where("user_id = ? AND server_id = ? AND stack_name = ? AND success = ?", f.adminID, target.ServerID, "core", true).
			Order("id").Pluck("command", &commands).Error)
		assert.Equal(t, []string{"pull", "up"}, commands, "each step is a completed operation recorded as the owner")
		require.NotNil(t, target.Steps[1].ExitCode)
		assert.Equal(t, 0, *target.Steps[1].ExitCode)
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
		{"up exits non-zero", func(a *scheduleAgent) { a.exitCodes["up"] = 1 }, "up: operation failed with exit code 1"},
		{"up never completes", func(a *scheduleAgent) { a.incomplete["up"] = true }, "up: operation did not report completion"},
		{"container unhealthy", func(a *scheduleAgent) {
			a.state = "unhealthy"
			a.details = func() []stack.Container {
				return []stack.Container{{Name: "core-web-1", State: "running", Started: "2026-12-10T03:00:00Z", Health: &stack.HealthStatus{Status: "unhealthy"}}}
			}
		}, "service web is failing its health check"},
		{"container exited", func(a *scheduleAgent) {
			a.state = "stopped"
			a.details = func() []stack.Container {
				return []stack.Container{{Name: "core-web-1", State: "exited"}}
			}
		}, "service web is stopped"},
		{"init service failed", func(a *scheduleAgent) {
			a.state = "failed"
			a.details = func() []stack.Container {
				return []stack.Container{{Name: "core-web-1", State: "exited"}}
			}
		}, "service web did not complete successfully"},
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
		j.Targets[0].Steps[2].SettleSeconds = 1
		j.Targets[0].Steps[2].TimeoutSeconds = 3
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
		require.NotNil(t, target.Steps[0].OperationLogID)
		require.NotNil(t, target.Steps[1].OperationLogID)
		var recorded int64
		require.NoError(t, f.app.DB.Table("operation_logs").
			Where("id IN ? AND user_id = ?", []uint{*target.Steps[0].OperationLogID, *target.Steps[1].OperationLogID}, operator.userID).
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

func TestScheduledJobPausesItselfWhenItCanNoLongerRun(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name   string
		setup  func(t *testing.T, f scheduleFixture) schedules.Job
		reason string
	}{
		{"owner deleted", func(t *testing.T, f scheduleFixture) schedules.Job {
			gone := &e2etesting.TestUser{Username: "sched-selfpause-0-gone", Email: "sched-selfpause-0-gone@example.com", Password: "password123"}
			f.app.CreateAdminTestUser(t, gone)
			job := f.insertJob(t, gone.ID, nil)
			var owner user.User
			require.NoError(t, f.app.DB.First(&owner, gone.ID).Error)
			require.NoError(t, f.app.DB.Delete(&owner).Error)
			return job
		}, "the job's owner was deleted"},
		{"timezone no longer known", func(t *testing.T, f scheduleFixture) schedules.Job {
			return f.insertJob(t, f.adminID, func(j *schedules.Job) { j.Timezone = "Mars/Olympus" })
		}, "its schedule can no longer be used: timezone must be an IANA name such as Europe/London"},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, fmt.Sprintf("sched-selfpause-%d", i))
			job := tc.setup(t, f)

			f.runDue(t)
			f.runDue(t)

			assert.Empty(t, f.runs(t, job.ID))
			assert.Empty(t, f.calls.list(), "no server is touched")
			var stored schedules.Job
			require.NoError(t, f.app.DB.First(&stored, job.ID).Error)
			assert.NotNil(t, stored.PausedAt)
			assert.Nil(t, stored.PausedByUserID)
			assert.Nil(t, stored.NextRunAt)
			assert.Equal(t, tc.reason, stored.PausedReason)
		})
	}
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

func commandStep(service string, runAfterFailure bool, arguments ...string) schedules.JobStep {
	return schedules.JobStep{Type: schedules.StepCommand, Services: []string{service}, Arguments: arguments, TimeoutSeconds: 30, RunAfterFailure: runAfterFailure}
}

func TestScheduledJobRunsStepsInOrderAndCleanUpStepsAfterAFailure(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-steps")
	f.first.set(func(a *scheduleAgent) { a.exitCodes["up"] = 1 })
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
		everyTarget(j,
			commandStep("web", false, "php", "artisan", "down"),
			schedules.JobStep{Type: schedules.StepPull},
			schedules.JobStep{Type: schedules.StepUp},
			schedules.JobStep{Type: schedules.StepWaitHealthy, TimeoutSeconds: 5},
			commandStep("web", true, "php", "artisan", "up"),
		)
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "up: operation failed with exit code 1", run.Reason)
	assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetNotReached}, targetStateList(run))
	assert.Equal(t, []string{
		f.first.name + ":exec php artisan down", f.first.name + ":pull", f.first.name + ":up", f.first.name + ":exec php artisan up",
	}, f.calls.list(), "the clean-up command runs after the failure and the second server is never touched")

	steps := run.Targets[0].Steps
	assert.Equal(t, []string{schedules.TargetSucceeded, schedules.TargetSucceeded, schedules.TargetFailed, schedules.TargetSkipped, schedules.TargetSucceeded}, stepStates(run.Targets[0]))
	assert.Equal(t, "an earlier step failed", steps[3].Reason)
	require.NotNil(t, steps[2].ExitCode)
	assert.Equal(t, 1, *steps[2].ExitCode)
	require.NotNil(t, steps[4].ExitCode)
	assert.Equal(t, 0, *steps[4].ExitCode)
	assert.Empty(t, run.Targets[1].Steps)

	f.first.mu.Lock()
	request := f.first.requests[0]
	f.first.mu.Unlock()
	assert.Equal(t, agentOperationBody{Command: "exec", Options: []string{"php", "artisan", "down"}, Services: []string{"web"}, TimeoutSeconds: 30}, request)
	require.NotNil(t, steps[0].OperationLogID)
	var command string
	require.NoError(t, f.app.DB.Table("operation_logs").Where("id = ? AND user_id = ?", *steps[0].OperationLogID, f.adminID).Pluck("command", &command).Error)
	assert.Equal(t, "exec", command, "the command's output is an operation in Activity")
}

func TestScheduledJobRunsEachTargetsOwnStepsOnItsOwnStack(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-targets")
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
		j.Targets[0].Steps = jobSteps(schedules.JobStep{Type: schedules.StepPull}, schedules.JobStep{Type: schedules.StepUp})
		j.Targets[1].StackName = "edge"
		j.Targets[1].Steps = jobSteps(
			schedules.JobStep{Type: schedules.StepCompose, Operation: "restart", Services: []string{"web", "db"}, Arguments: []string{"-t", "5"}},
			schedules.JobStep{Type: schedules.StepWaitHealthy, Services: []string{"web"}, TimeoutSeconds: 5},
		)
		j.Targets = append(j.Targets, schedules.JobTarget{ServerID: f.first.server.ID, StackName: "edge", Position: 2, Steps: jobSteps(
			schedules.JobStep{Type: schedules.StepCompose, Operation: "stop", Services: []string{"db"}},
		)})
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunSucceeded, run.Outcome, run.Reason)
	assert.Equal(t, []string{
		f.first.name + ":pull", f.first.name + ":up",
		f.second.name + "/edge:restart",
		f.first.name + "/edge:stop",
	}, f.calls.list())
	assert.Equal(t, []string{"core", "edge", "edge"}, []string{run.Targets[0].StackName, run.Targets[1].StackName, run.Targets[2].StackName})

	f.second.mu.Lock()
	restart := f.second.requests[0]
	f.second.mu.Unlock()
	assert.Equal(t, agentOperationBody{Command: "restart", Options: []string{"-t", "5"}, Services: []string{"web", "db"}}, restart)
	steps := run.Targets[1].Steps
	require.Len(t, steps, 2)
	assert.Equal(t, schedules.StepCompose, steps[0].Type)
	assert.Equal(t, "restart", steps[0].Operation)
	assert.Equal(t, []string{"web", "db"}, steps[0].Services)
	require.NotNil(t, steps[0].OperationLogID)
	var logged struct {
		Command   string
		StackName string
	}
	require.NoError(t, f.app.DB.Table("operation_logs").Select("command, stack_name").Where("id = ?", *steps[0].OperationLogID).Scan(&logged).Error)
	assert.Equal(t, "restart", logged.Command)
	assert.Equal(t, "edge", logged.StackName, "the operation runs against the target's own stack")
}

func TestScheduledJobCarriesOnPastAFailedTargetOnlyWhenTheTargetAllowsIt(t *testing.T) {
	t.Parallel()
	for i, carryOn := range []bool{true, false} {
		t.Run(fmt.Sprintf("continue on failure %t", carryOn), func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, fmt.Sprintf("sched-carryon-%d", i))
			f.first.set(func(a *scheduleAgent) { a.exitCodes["up"] = 1 })
			job := f.insertJob(t, f.adminID, func(j *schedules.Job) { j.Targets[0].ContinueOnFailure = carryOn })

			f.runDue(t)

			run := f.onlyRun(t, job.ID)
			assert.Equal(t, schedules.RunFailed, run.Outcome, "a failed target fails the run even when later targets go ahead")
			assert.Equal(t, "up: operation failed with exit code 1", run.Reason)
			if carryOn {
				assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetSucceeded}, targetStateList(run))
				assert.Equal(t, []string{f.first.name + ":pull", f.first.name + ":up", f.second.name + ":pull", f.second.name + ":up"}, f.calls.list())
				return
			}
			assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetNotReached}, targetStateList(run))
			assert.Equal(t, []string{f.first.name + ":pull", f.first.name + ":up"}, f.calls.list())
		})
	}
}

func TestScheduledJobCommandThatTimesOutFailsAndCleanUpStillRuns(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-timeout")
	f.first.set(func(a *scheduleAgent) {
		a.delays["exec sleep 600"] = 1500 * time.Millisecond
		a.exitCodes["exec sleep 600"] = 1
	})
	slow := commandStep("web", false, "sleep", "600")
	slow.TimeoutSeconds = 1
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
		everyTarget(j, slow, schedules.JobStep{Type: schedules.StepPull}, commandStep("web", true, "echo", "done"))
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "command did not finish within 1 seconds and was stopped; it may still be running in the container", run.Reason)
	assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetSkipped, schedules.TargetSucceeded}, stepStates(run.Targets[0]))
	assert.Nil(t, run.Targets[0].Steps[0].ExitCode, "a stopped command has no exit code of its own")
	assert.Equal(t, []string{f.first.name + ":exec sleep 600", f.first.name + ":exec echo done"}, f.calls.list())
}

func TestScheduledJobSkipsServersItCannotStartOnWithoutTouchingThem(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name        string
		breakServer func(t *testing.T, f scheduleFixture)
		reason      string
	}{
		{"server deleted", func(t *testing.T, f scheduleFixture) {
			require.NoError(t, f.app.DB.Delete(&server.Server{}, f.first.server.ID).Error)
		}, "the server no longer exists"},
		{"stack missing", func(t *testing.T, f scheduleFixture) {
			f.first.set(func(a *scheduleAgent) { a.detailStatus = http.StatusNotFound })
		}, "the stack does not exist on this server"},
		{"service missing from the stack", func(t *testing.T, f scheduleFixture) {
			f.first.set(func(a *scheduleAgent) { a.services = []string{"web"} })
		}, "service db is not in the stack on this server"},
	}
	for i, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			f := setupScheduleFixture(t, fmt.Sprintf("sched-skip-%d", i))
			job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
				everyTarget(j, commandStep("db", false, "true"), schedules.JobStep{Type: schedules.StepPull}, schedules.JobStep{Type: schedules.StepUp})
			})
			tc.breakServer(t, f)

			f.runDue(t)

			run := f.onlyRun(t, job.ID)
			assert.Equal(t, schedules.RunPartial, run.Outcome)
			assert.Equal(t, []string{schedules.TargetSkipped, schedules.TargetSucceeded}, targetStateList(run))
			assert.Equal(t, tc.reason, run.Targets[0].Reason)
			assert.Empty(t, run.Targets[0].Steps)
			assert.Equal(t, []string{f.second.name + ":exec true", f.second.name + ":pull", f.second.name + ":up"}, f.calls.list())
		})
	}
}

func TestScheduledJobStopsWhenAServerCannotBeRead(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-unreadable")
	f.first.set(func(a *scheduleAgent) { a.detailStatus = http.StatusBadGateway })
	job := f.insertJob(t, f.adminID, nil)

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "the stack could not be read on this server", run.Reason)
	assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetNotReached}, targetStateList(run))
	assert.Empty(t, f.calls.list())
}

func TestScheduledJobBackupStepFailsWhenBackupsAreNotEnabled(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-nobackup")
	require.NoError(t, f.app.DB.Model(&server.Server{}).Where("id = ?", f.first.server.ID).Update("backups_enabled", false).Error)
	job := f.insertJob(t, f.adminID, func(j *schedules.Job) {
		everyTarget(j, schedules.JobStep{Type: schedules.StepBackup}, schedules.JobStep{Type: schedules.StepPull})
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunFailed, run.Outcome)
	assert.Equal(t, "backup: backups are not enabled for this server", run.Reason)
	assert.Equal(t, []string{schedules.TargetFailed, schedules.TargetSkipped}, stepStates(run.Targets[0]))
	assert.Empty(t, f.calls.list(), "the update does not go ahead without its backup")
}

func TestScheduledJobSkipsAServerWhereABackupStepNeedsBackupsManage(t *testing.T) {
	t.Parallel()
	f := setupScheduleFixture(t, "sched-backupperm")
	adminClient := f.app.SessionHelper.SimulateLogin(t, f.app.AuthHelper, "sched-backupperm-admin", "password123")
	owner := setupDoubleScopeFixture(t, f.app, adminClient, "sched-backupperm-owner", permnames.StacksManage, f.first.server.ID)
	grantStackPermission(t, adminClient, owner.roleID, f.first.server.ID, permnames.SchedulesManage)
	for _, perm := range []string{permnames.StacksRead, permnames.StacksManage, permnames.SchedulesManage} {
		grantStackPermission(t, adminClient, owner.roleID, f.second.server.ID, perm)
	}
	job := f.insertJob(t, owner.userID, func(j *schedules.Job) {
		j.Targets[0].Steps = jobSteps(schedules.JobStep{Type: schedules.StepBackup}, schedules.JobStep{Type: schedules.StepPull}, schedules.JobStep{Type: schedules.StepUp})
		j.Targets[1].Steps = jobSteps(schedules.JobStep{Type: schedules.StepPull}, schedules.JobStep{Type: schedules.StepUp})
	})

	f.runDue(t)

	run := f.onlyRun(t, job.ID)
	assert.Equal(t, schedules.RunPartial, run.Outcome)
	assert.Equal(t, []string{schedules.TargetSkipped, schedules.TargetSucceeded}, targetStateList(run))
	assert.Equal(t, "the owner no longer has permission to update this stack", run.Targets[0].Reason)
	assert.Equal(t, []string{f.second.name + ":pull", f.second.name + ":up"}, f.calls.list())
}
