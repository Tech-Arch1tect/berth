package e2e

import (
	"encoding/json"
	"net/http"
	"net/url"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/operationlogs"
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

func updateSteps() []schedules.StepRequest {
	return []schedules.StepRequest{
		{Type: schedules.StepPull},
		{Type: schedules.StepUp},
		{Type: schedules.StepWaitHealthy, SettleSeconds: 10, TimeoutSeconds: 180},
	}
}

func (f scheduleAPIFixture) jobRequest(serverIDs ...uint) map[string]any {
	targets := make([]schedules.TargetRequest, 0, len(serverIDs))
	for _, serverID := range serverIDs {
		targets = append(targets, schedules.TargetRequest{ServerID: serverID, StackName: "core", Steps: updateSteps()})
	}
	return map[string]any{
		"name":            "patch core",
		"targets":         targets,
		"cron_expression": "0 3 * * 0",
		"timezone":        "Europe/London",
		"window_end":      "05:00",
	}
}

func targetServers(targets []schedules.JobTargetInfo) []string {
	servers := make([]string, 0, len(targets))
	for _, target := range targets {
		servers = append(servers, target.ServerName+"/"+target.StackName)
	}
	return servers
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
	assert.Equal(t, []string{"sapi-create-second/core", "sapi-create-first/core"}, targetServers(job.Targets))
	assert.Equal(t, f.second.ID, job.Targets[0].ServerID)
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
		{"no targets", func(r map[string]any) { r["targets"] = []schedules.TargetRequest{} }},
		{"target without steps", func(r map[string]any) {
			r["targets"] = []schedules.TargetRequest{{ServerID: f.first.ID, StackName: "core"}}
		}},
		{"invalid stack name", func(r map[string]any) {
			r["targets"] = []schedules.TargetRequest{{ServerID: f.first.ID, StackName: "../etc", Steps: updateSteps()}}
		}},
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

func TestScheduledJobStepsAreValidated(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-steps")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryValidation, e2etesting.ValueHigh)

	command := func(change func(*schedules.StepRequest)) schedules.StepRequest {
		step := schedules.StepRequest{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "down"}, TimeoutSeconds: 60}
		change(&step)
		return step
	}
	compose := func(operation string, options ...string) schedules.StepRequest {
		return schedules.StepRequest{Type: schedules.StepCompose, Operation: operation, Services: []string{"web"}, Arguments: options}
	}
	cases := []struct {
		name    string
		step    schedules.StepRequest
		message string
	}{
		{"unknown type", schedules.StepRequest{Type: "restart"}, "target 2, step 2: the type must be"},
		{"command without a service", command(func(s *schedules.StepRequest) { s.Services = nil }), "target 2, step 2: choose the service"},
		{"command in two services", command(func(s *schedules.StepRequest) { s.Services = []string{"app", "web"} }), "target 2, step 2: choose the service"},
		{"command service that is an option", command(func(s *schedules.StepRequest) { s.Services = []string{"-T"} }), `target 2, step 2: \"-T\" is not a valid service name`},
		{"command without arguments", command(func(s *schedules.StepRequest) { s.Arguments = nil }), "target 2, step 2: enter the command"},
		{"command with an empty program", command(func(s *schedules.StepRequest) { s.Arguments = []string{"", "x"} }), "target 2, step 2: enter the command"},
		{"command with NUL", command(func(s *schedules.StepRequest) { s.Arguments = []string{"sh", "-c", "a\x00b"} }), "target 2, step 2: arguments cannot contain NUL"},
		{"command without a timeout", command(func(s *schedules.StepRequest) { s.TimeoutSeconds = 0 }), "target 2, step 2: the timeout must be between 1 and 86400"},
		{"pull with options", schedules.StepRequest{Type: schedules.StepPull, Arguments: []string{"--quiet"}}, "target 2, step 2: pull steps take no services"},
		{"up with services", schedules.StepRequest{Type: schedules.StepUp, Services: []string{"web"}}, "target 2, step 2: up steps take no services"},
		{"pull with an operation", schedules.StepRequest{Type: schedules.StepPull, Operation: "down"}, "target 2, step 2: pull steps take no operation"},
		{"compose operation outside the allowed set", compose("build"), "target 2, step 2: the operation must be up, down, start, stop, restart or pull"},
		{"compose exec", compose("exec", "id"), "target 2, step 2: the operation must be"},
		{"compose flag that is not allowed", compose("up", "--privileged"), "target 2, step 2: the options are not allowed for docker compose up"},
		{"compose flag of another operation", compose("restart", "--rmi", "all"), "target 2, step 2: the options are not allowed for docker compose restart"},
		{"compose value with shell characters", compose("up", "--pull", "always;reboot"), "target 2, step 2: the options are not allowed"},
		{"compose down removing volumes", compose("down", "--volumes"), "target 2, step 2: a scheduled down cannot remove volumes"},
		{"compose down removing volumes by short flag", compose("down", "-v"), "target 2, step 2: a scheduled down cannot remove volumes"},
		{"compose down removing volumes with a value", compose("down", "--volumes=true"), "target 2, step 2: a scheduled down cannot remove volumes"},
		{"compose with a timeout", schedules.StepRequest{Type: schedules.StepCompose, Operation: "restart", TimeoutSeconds: 30}, "target 2, step 2: a compose step takes no timeout"},
		{"compose naming a service twice", schedules.StepRequest{Type: schedules.StepCompose, Operation: "restart", Services: []string{"web", "web"}}, "target 2, step 2: each service can appear only once"},
		{"health wait with a short timeout", schedules.StepRequest{Type: schedules.StepWaitHealthy, TimeoutSeconds: 5}, "target 2, step 2: the timeout must be between 10 and 3600"},
		{"health wait with a negative settle", schedules.StepRequest{Type: schedules.StepWaitHealthy, SettleSeconds: -1, TimeoutSeconds: 60}, "target 2, step 2: the settle time"},
		{"health wait with a command", schedules.StepRequest{Type: schedules.StepWaitHealthy, TimeoutSeconds: 60, Arguments: []string{"true"}}, "target 2, step 2: a health wait takes no command"},
	}
	for _, tc := range cases {
		request := f.jobRequest(f.first.ID)
		request["targets"] = []schedules.TargetRequest{
			{ServerID: f.first.ID, StackName: "core", Steps: updateSteps()},
			{ServerID: f.first.ID, StackName: "edge", Steps: []schedules.StepRequest{{Type: schedules.StepPull}, tc.step}},
		}
		resp, err := f.owner.Post("/api/v1/schedules", request)
		require.NoError(t, err)
		assert.Equal(t, http.StatusBadRequest, resp.StatusCode, tc.name+": "+resp.GetString())
		assert.Contains(t, resp.GetString(), tc.message, tc.name)
	}

	var jobs int64
	require.NoError(t, f.app.DB.Model(&schedules.Job{}).Count(&jobs).Error)
	assert.Zero(t, jobs)
}

func TestScheduledJobTargetsAndTheirStepsAreStoredInOrder(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-stepsave")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
	TagTest(t, "PUT", "/api/v1/schedules/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	request := f.jobRequest()
	request["targets"] = []schedules.TargetRequest{
		{ServerID: f.first.ID, StackName: "core", Steps: []schedules.StepRequest{
			{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "down"}, TimeoutSeconds: 60},
			{Type: schedules.StepPull},
			{Type: schedules.StepUp},
			{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "up"}, TimeoutSeconds: 60, RunAfterFailure: true},
		}},
		{ServerID: f.second.ID, StackName: "edge", ContinueOnFailure: true, Steps: []schedules.StepRequest{
			{Type: schedules.StepCompose, Operation: "restart", Services: []string{"web", "worker"}, Arguments: []string{"-t", "5"}},
			{Type: schedules.StepWaitHealthy, Services: []string{"web"}, SettleSeconds: 5, TimeoutSeconds: 60},
		}},
		{ServerID: f.first.ID, StackName: "edge", Steps: []schedules.StepRequest{
			{Type: schedules.StepCompose, Operation: "down", Arguments: []string{"--remove-orphans"}},
		}},
	}
	resp, err := f.owner.Post("/api/v1/schedules", request)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var created response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&created))
	assert.Equal(t, []schedules.JobTargetInfo{
		{ServerID: f.first.ID, ServerName: "sapi-stepsave-first", StackName: "core", Steps: []schedules.JobStepInfo{
			{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "down"}, TimeoutSeconds: 60},
			{Type: schedules.StepPull, Services: []string{}, Arguments: []string{}},
			{Type: schedules.StepUp, Services: []string{}, Arguments: []string{}},
			{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "up"}, TimeoutSeconds: 60, RunAfterFailure: true},
		}},
		{ServerID: f.second.ID, ServerName: "sapi-stepsave-second", StackName: "edge", ContinueOnFailure: true, Steps: []schedules.JobStepInfo{
			{Type: schedules.StepCompose, Operation: "restart", Services: []string{"web", "worker"}, Arguments: []string{"-t", "5"}},
			{Type: schedules.StepWaitHealthy, Services: []string{"web"}, Arguments: []string{}, SettleSeconds: 5, TimeoutSeconds: 60},
		}},
		{ServerID: f.first.ID, ServerName: "sapi-stepsave-first", StackName: "edge", Steps: []schedules.JobStepInfo{
			{Type: schedules.StepCompose, Operation: "down", Services: []string{}, Arguments: []string{"--remove-orphans"}},
		}},
	}, created.Data.Targets, "the same server can appear in several targets, each with its own stack and steps")

	path := "/api/v1/schedules/" + Itoa(created.Data.ID)
	changed := f.jobRequest(f.second.ID)
	resp, err = f.owner.Put(path, changed)
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var updated response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&updated))
	assert.Equal(t, []string{"sapi-stepsave-second/core"}, targetServers(updated.Data.Targets))

	var targets, steps int64
	require.NoError(t, f.app.DB.Model(&schedules.JobTarget{}).Where("job_id = ?", created.Data.ID).Count(&targets).Error)
	require.NoError(t, f.app.DB.Model(&schedules.JobStep{}).
		Where("target_id IN (?)", f.app.DB.Model(&schedules.JobTarget{}).Select("id").Where("job_id = ?", created.Data.ID)).
		Count(&steps).Error)
	assert.Equal(t, int64(1), targets, "replacing the targets leaves no earlier targets behind")
	assert.Equal(t, int64(3), steps)
	var orphaned int64
	require.NoError(t, f.app.DB.Model(&schedules.JobStep{}).
		Where("target_id NOT IN (?)", f.app.DB.Model(&schedules.JobTarget{}).Select("id")).
		Count(&orphaned).Error)
	assert.Zero(t, orphaned, "the earlier targets' steps are removed with them")
}

func TestScheduledJobPermissionsAreCheckedOnEachTargetsOwnStack(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-stackscope")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
	TagTest(t, "GET", "/api/v1/schedules", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	scoped := setupDoubleScopeFixture(t, f.app, f.admin, "sapi-stackscope-scoped", permnames.StacksRead, f.first.ID)
	for _, perm := range []string{permnames.StacksManage, permnames.SchedulesManage} {
		grantStackPatternPermission(t, f.admin, scoped.roleID, f.first.ID, perm, "core")
	}
	client := f.app.HTTPClient.WithBearerToken(scoped.userJWT)
	edgeTarget := schedules.TargetRequest{ServerID: f.first.ID, StackName: "edge", Steps: updateSteps()}

	request := f.jobRequest(f.first.ID)
	request["targets"] = append(request["targets"].([]schedules.TargetRequest), edgeTarget)
	resp, err := client.Post("/api/v1/schedules", request)
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, "permissions on core do not cover a target on edge: "+resp.GetString())

	resp, err = client.Post("/api/v1/schedules", f.jobRequest(f.first.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())

	resp, err = f.admin.Post("/api/v1/schedules", request)
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var mixed response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&mixed))
	visible := listJobs(t, client)
	require.Len(t, visible, 1, "a job with a target on a stack outside the caller's schedules.manage is hidden")
	assert.NotEqual(t, mixed.Data.ID, visible[0].ID)
	resp, err = client.Get("/api/v1/schedules/" + Itoa(mixed.Data.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())
}

func TestScheduledJobBackupStepsNeedBackupsManageWhereTheyRun(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-backupperm")
	TagTest(t, "POST", "/api/v1/schedules", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	withSteps := func(first, second []schedules.StepRequest) map[string]any {
		request := f.jobRequest()
		request["targets"] = []schedules.TargetRequest{
			{ServerID: f.first.ID, StackName: "core", Steps: first},
			{ServerID: f.second.ID, StackName: "core", Steps: second},
		}
		return request
	}
	backupAndPull := []schedules.StepRequest{{Type: schedules.StepBackup}, {Type: schedules.StepPull}}
	pull := []schedules.StepRequest{{Type: schedules.StepPull}}
	resp, err := f.owner.Post("/api/v1/schedules", withSteps(pull, backupAndPull))
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, "the owner holds no backups.manage: "+resp.GetString())

	resp, err = f.admin.Post("/api/v1/schedules", withSteps(backupAndPull, pull))
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var job response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&job))
	watched := listJobs(t, f.owner)
	require.Len(t, watched, 1)
	assert.False(t, watched[0].CanOperate, "a backup step needs backups.manage where it runs")
	resp, err = f.owner.Post("/api/v1/schedules/"+Itoa(job.Data.ID)+"/runs", nil)
	require.NoError(t, err)
	assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())

	wait := []schedules.StepRequest{{Type: schedules.StepWaitHealthy, TimeoutSeconds: 60}}
	resp, err = f.owner.Post("/api/v1/schedules", withSteps(wait, wait))
	require.NoError(t, err)
	assert.Equal(t, http.StatusCreated, resp.StatusCode, "a health wait needs only schedules.manage and stacks.read: "+resp.GetString())
}

func TestOperationsRefuseExecFromUsers(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-exec")
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/operations", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	resp, err := f.admin.Post("/api/v1/servers/"+Itoa(f.first.ID)+"/stacks/core/operations", map[string]any{
		"command": "exec", "services": []string{"web"}, "options": []string{"id"}, "timeout_seconds": 30,
	})
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, resp.StatusCode, resp.GetString())
	assert.Contains(t, resp.GetString(), "only started by scheduled jobs")
	var logged int64
	require.NoError(t, f.app.DB.Table("operation_logs").Where("command = ?", "exec").Count(&logged).Error)
	assert.Zero(t, logged)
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
	assert.Equal(t, []string{"sapi-pause-first/core"}, targetServers(changed.Data.Targets))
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

	pullID, upID, success, failure := uint(11), uint(12), 0, 1
	finished := time.Now().UTC().Truncate(time.Second)
	run := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), FinishedAt: &finished, Outcome: schedules.RunFailed, Reason: "up: operation failed with exit code 1", Targets: []schedules.RunTarget{
		{ServerID: f.first.ID, StackName: "core", Position: 0, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", Steps: []schedules.RunStep{
			{Position: 1, Type: schedules.StepPull, State: schedules.TargetSucceeded, ExitCode: &success, OperationLogID: &pullID, StartedAt: &finished, FinishedAt: &finished},
			{Position: 0, Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "down"}, State: schedules.TargetSucceeded},
			{Position: 2, Type: schedules.StepUp, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", ExitCode: &failure, OperationLogID: &upID},
			{Position: 3, Type: schedules.StepCompose, Operation: "restart", Services: []string{"web"}, Arguments: []string{"-t", "5"}, RunAfterFailure: true, State: schedules.TargetSucceeded},
		}},
		{ServerID: f.second.ID, StackName: "edge", Position: 1, State: schedules.TargetNotReached},
	}}
	require.NoError(t, f.app.DB.Create(&run).Error)

	resp, err := f.watcher.Get("/api/v1/schedules/" + Itoa(job.ID) + "/runs/" + Itoa(run.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var detail response.Response[schedules.JobRunDetail]
	require.NoError(t, resp.GetJSON(&detail))
	assert.Equal(t, schedules.RunFailed, detail.Data.Outcome)
	require.Len(t, detail.Data.Targets, 2)
	require.Len(t, detail.Data.Targets[0].Steps, 4)
	require.NotNil(t, detail.Data.Targets[0].Steps[1].StartedAt)
	assert.True(t, detail.Data.Targets[0].Steps[1].StartedAt.Equal(finished))
	detail.Data.Targets[0].Steps[1].StartedAt, detail.Data.Targets[0].Steps[1].FinishedAt = nil, nil
	for i := range detail.Data.Targets[0].Steps {
		assert.NotZero(t, detail.Data.Targets[0].Steps[i].ID)
		detail.Data.Targets[0].Steps[i].ID = 0
	}
	assert.Equal(t, []schedules.JobRunTargetInfo{
		{ServerID: f.first.ID, ServerName: "sapi-run-first", StackName: "core", Position: 0, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", Steps: []schedules.JobRunStepInfo{
			{Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"php", "artisan", "down"}, State: schedules.TargetSucceeded},
			{Type: schedules.StepPull, Services: []string{}, Arguments: []string{}, State: schedules.TargetSucceeded, ExitCode: &success, OperationLogID: &pullID},
			{Type: schedules.StepUp, Services: []string{}, Arguments: []string{}, State: schedules.TargetFailed, Reason: "up: operation failed with exit code 1", ExitCode: &failure, OperationLogID: &upID},
			{Type: schedules.StepCompose, Operation: "restart", Services: []string{"web"}, Arguments: []string{"-t", "5"}, RunAfterFailure: true, State: schedules.TargetSucceeded},
		}},
		{ServerID: f.second.ID, ServerName: "sapi-run-second", StackName: "edge", Position: 1, State: schedules.TargetNotReached, Steps: []schedules.JobRunStepInfo{}},
	}, detail.Data.Targets, "steps come back in job order with their outcome")

	resp, err = f.owner.Get("/api/v1/schedules/" + Itoa(job.ID))
	require.NoError(t, err)
	var jobDetail response.Response[schedules.JobInfo]
	require.NoError(t, resp.GetJSON(&jobDetail))
	require.NotNil(t, jobDetail.Data.LastRun)
	assert.Equal(t, schedules.RunFailed, jobDetail.Data.LastRun.Outcome)

	resp, err = f.owner.Get("/api/v1/schedules/" + Itoa(other.ID) + "/runs/" + Itoa(run.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, "a run is only reachable through its own job")
}

func TestScheduledJobRunsArePaged(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-page")
	job := f.createJob(t)
	TagTest(t, "GET", "/api/v1/schedules/:id/runs", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)

	ids := make([]uint, 0, 25)
	for range 25 {
		run := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: schedules.RunSucceeded}
		require.NoError(t, f.app.DB.Create(&run).Error)
		ids = append(ids, run.ID)
	}
	path := "/api/v1/schedules/" + Itoa(job.ID) + "/runs"
	page := func(client *e2etesting.HTTPClient, query string) response.Response[[]schedules.JobRunSummary] {
		t.Helper()
		resp, err := client.Get(path + query)
		require.NoError(t, err)
		require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
		var list response.Response[[]schedules.JobRunSummary]
		require.NoError(t, resp.GetJSON(&list))
		return list
	}

	first := page(f.watcher, "")
	require.Len(t, first.Data, 20)
	require.NotNil(t, first.Meta)
	require.NotNil(t, first.Meta.TotalCount)
	assert.Equal(t, 25, *first.Meta.TotalCount)
	assert.Equal(t, ids[24], first.Data[0].ID, "newest first")
	second := page(f.watcher, "?page=2&per_page=20")
	require.Len(t, second.Data, 5, "a viewer who is not the owner reaches runs older than the first page")
	assert.Equal(t, ids[0], second.Data[4].ID)

	resp, err := f.watcher.Get(path + "?per_page=101")
	require.NoError(t, err)
	assert.Equal(t, http.StatusBadRequest, resp.StatusCode)
	resp, err = f.partial.Get(path)
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, "runs of a job the caller cannot see are not found")
}

func TestScheduledJobStepOutputFollowsJobVisibility(t *testing.T) {
	t.Parallel()
	f := setupScheduleAPIFixture(t, "sapi-output")
	job := f.createJob(t)
	other := f.createJob(t)
	TagTest(t, "GET", "/api/v1/schedules/:id/runs/:runid/steps/:stepid/output", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	operation := func(serverID uint, command, output string) *uint {
		log := operationlogs.OperationLog{UserID: f.ownerID, ServerID: serverID, StackName: "core", OperationID: command + "-" + Itoa(serverID), Command: command, StartTime: time.Now()}
		require.NoError(t, f.app.DB.Create(&log).Error)
		require.NoError(t, f.app.DB.Create(&operationlogs.OperationLogMessage{OperationLogID: log.ID, MessageType: "stdout", MessageData: output, Timestamp: time.Now()}).Error)
		return &log.ID
	}
	withoutRead := f.app.DB.Exec(`DELETE FROM server_role_stack_permissions WHERE server_id = ?
		AND permission_id = (SELECT id FROM permissions WHERE name = ?)
		AND role_id IN (SELECT role_id FROM user_roles WHERE user_id = ?)`, f.first.ID, permnames.StacksRead, f.watchID)
	require.NoError(t, withoutRead.Error)
	require.Equal(t, int64(1), withoutRead.RowsAffected, "the watcher keeps schedules.manage but loses stacks.read on the first server")
	removed := uint(987654)
	run := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: schedules.RunFailed, Targets: []schedules.RunTarget{
		{ServerID: f.first.ID, StackName: "core", Position: 0, State: schedules.TargetSucceeded, Steps: []schedules.RunStep{
			{Position: 0, Type: schedules.StepPull, State: schedules.TargetSucceeded, OperationLogID: operation(f.first.ID, "pull", "pulled core images")},
			{Position: 1, Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"env"}, State: schedules.TargetSucceeded, OperationLogID: operation(f.first.ID, "exec", "DB_PASSWORD=first")},
			{Position: 2, Type: schedules.StepWaitHealthy, State: schedules.TargetSucceeded},
		}},
		{ServerID: f.second.ID, StackName: "core", Position: 1, State: schedules.TargetFailed, Steps: []schedules.RunStep{
			{Position: 0, Type: schedules.StepCommand, Services: []string{"app"}, Arguments: []string{"env"}, State: schedules.TargetSucceeded, OperationLogID: operation(f.second.ID, "exec", "DB_PASSWORD=second")},
			{Position: 1, Type: schedules.StepUp, State: schedules.TargetFailed, OperationLogID: &removed},
		}},
	}}
	require.NoError(t, f.app.DB.Create(&run).Error)
	later := schedules.Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: schedules.RunSucceeded}
	require.NoError(t, f.app.DB.Create(&later).Error)
	pull, firstCommand, wait := run.Targets[0].Steps[0].ID, run.Targets[0].Steps[1].ID, run.Targets[0].Steps[2].ID
	secondCommand, up := run.Targets[1].Steps[0].ID, run.Targets[1].Steps[1].ID

	output := func(client *e2etesting.HTTPClient, jobID, runID, stepID uint) (int, string) {
		t.Helper()
		resp, err := client.Get("/api/v1/schedules/" + Itoa(jobID) + "/runs/" + Itoa(runID) + "/steps/" + Itoa(stepID) + "/output")
		require.NoError(t, err)
		return resp.StatusCode, resp.GetString()
	}

	status, body := output(f.watcher, job.ID, run.ID, pull)
	require.Equal(t, http.StatusOK, status, body)
	var detail response.Response[operationlogs.OperationLogDetailData]
	require.NoError(t, json.Unmarshal([]byte(body), &detail))
	require.Len(t, detail.Data.Messages, 1)
	assert.Equal(t, "pulled core images", detail.Data.Messages[0].MessageData, "a viewer reads output recorded under the owner")

	status, body = output(f.watcher, job.ID, run.ID, secondCommand)
	require.Equal(t, http.StatusOK, status, body)
	assert.Contains(t, body, "DB_PASSWORD=second", "command output is shown where the viewer holds stacks.read")

	status, body = output(f.watcher, job.ID, run.ID, firstCommand)
	assert.Equal(t, http.StatusForbidden, status)
	assert.NotContains(t, body, "DB_PASSWORD")
	status, body = output(f.owner, job.ID, run.ID, firstCommand)
	require.Equal(t, http.StatusOK, status, body)
	assert.Contains(t, body, "DB_PASSWORD=first")

	status, body = output(f.watcher, job.ID, run.ID, up)
	assert.Equal(t, http.StatusNotFound, status)
	assert.Contains(t, body, "no longer kept")
	status, _ = output(f.watcher, job.ID, run.ID, wait)
	assert.Equal(t, http.StatusNotFound, status, "a step that ran no operation has no output")

	for name, request := range map[string][3]uint{
		"another job":           {other.ID, run.ID, pull},
		"another run":           {job.ID, later.ID, pull},
		"a step that is absent": {job.ID, run.ID, up + 1000},
	} {
		status, body = output(f.owner, request[0], request[1], request[2])
		assert.Equal(t, http.StatusNotFound, status, name)
		assert.NotContains(t, body, "pulled core images", name)
	}
	status, body = output(f.partial, job.ID, run.ID, pull)
	assert.Equal(t, http.StatusNotFound, status, "a caller who cannot see the job cannot read its output")
	assert.NotContains(t, body, "pulled core images")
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
