package e2e

import (
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/apikey"
	"berth/internal/domain/imageupdates"
	"berth/internal/domain/monitoring"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/schedules"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/user"
	"berth/internal/domain/vulnscan"
	"berth/internal/pkg/config"
	"berth/internal/pkg/response"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type monitoringFixture struct {
	app     *TestApp
	admin   *e2etesting.HTTPClient
	adminID uint
	jwt     string
	apiKey  string
}

func setupMonitoringFixture(t *testing.T, prefix string, enabled bool) monitoringFixture {
	t.Helper()
	app := SetupTestAppWithConfig(t, func(cfg *config.Config) { cfg.Custom.MonitoringEndpointEnabled = enabled })
	app.Graph.SchedulesRunner.Stop()
	admin := &e2etesting.TestUser{Username: prefix + "-admin", Email: prefix + "-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)

	created, err := adminClient.Post("/api/v1/api-keys", map[string]any{"name": prefix + "-key"})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, created.StatusCode, created.GetString())
	var key response.Response[apikey.CreateAPIKeyData]
	require.NoError(t, created.GetJSON(&key))
	for _, permission := range []string{permnames.AdminServersRead, permnames.AdminServersWrite} {
		resp, err := adminClient.Post("/api/v1/api-keys/"+Itoa(key.Data.APIKey.ID)+"/scopes", map[string]any{"stack_pattern": "*", "permission": permission})
		require.NoError(t, err)
		require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	}

	var adminUser user.User
	require.NoError(t, app.DB.Where("username = ?", admin.Username).First(&adminUser).Error)

	return monitoringFixture{
		app: app, admin: adminClient, adminID: adminUser.ID,
		jwt: adminClient.BearerToken, apiKey: key.Data.PlainKey,
	}
}

func monitoringTokenHash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return base64.StdEncoding.EncodeToString(sum[:])
}

func (f monitoringFixture) createToken(t *testing.T, name string) monitoring.CreatedToken {
	t.Helper()
	resp, err := f.admin.Post("/api/v1/admin/monitoring-tokens", map[string]any{"name": name})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
	var created response.Response[monitoring.CreatedToken]
	require.NoError(t, resp.GetJSON(&created))
	return created.Data
}

func (f monitoringFixture) request(t *testing.T, method, path, authorization string) *e2etesting.Response {
	t.Helper()
	opts := &e2etesting.RequestOptions{Method: method, Path: path, Headers: map[string]string{}}
	if authorization != "" {
		opts.Headers["Authorization"] = authorization
	}
	resp, err := f.app.HTTPClient.Request(opts)
	require.NoError(t, err)
	return resp
}

func (f monitoringFixture) report(t *testing.T, token string) monitoring.Report {
	t.Helper()
	resp := f.request(t, http.MethodGet, "/api/v1/monitoring", "Bearer "+token)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var report response.Response[monitoring.Report]
	require.NoError(t, resp.GetJSON(&report))
	return report.Data
}

func assertAnswersAsUnknownRoute(t *testing.T, f monitoringFixture, method, path, authorization string) {
	t.Helper()
	unknownPath := "/api/v1/nonexistent" + strings.TrimPrefix(strings.TrimPrefix(path, "/api/v1/monitoring"), "/")
	want := f.request(t, method, unknownPath, authorization)
	got := f.request(t, method, path, authorization)
	assert.Equal(t, want.StatusCode, got.StatusCode, "%s %s with %q", method, path, authorization)
	assert.Equal(t, want.GetString(), got.GetString(), "%s %s with %q", method, path, authorization)
}

func TestMonitoringRefusalsAnswerAsAnUnknownRoute(t *testing.T) {
	t.Parallel()
	f := setupMonitoringFixture(t, "mon-refuse", true)
	TagTest(t, "GET", "/api/v1/monitoring", e2etesting.CategorySecurity, e2etesting.ValueHigh)

	revoked := f.createToken(t, "revoked")
	resp, err := f.admin.Delete(fmt.Sprintf("/api/v1/admin/monitoring-tokens/%d", revoked.Token.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	live := f.createToken(t, "live")

	authorizations := map[string]string{
		"no header":     "",
		"not a token":   "Bearer garbage",
		"wrong token":   "Bearer brthmon_" + strings.Repeat("A", 43),
		"revoked token": "Bearer " + revoked.Value,
		"no scheme":     live.Value,
		"api key":       "Bearer " + f.apiKey,
		"session":       "Bearer " + f.jwt,
	}
	for name, authorization := range authorizations {
		t.Run(name, func(t *testing.T) {
			assertAnswersAsUnknownRoute(t, f, http.MethodGet, "/api/v1/monitoring", authorization)
		})
	}

	t.Run("token in the URL", func(t *testing.T) {
		want := f.request(t, http.MethodGet, "/api/v1/nonexistent?token="+live.Value, "")
		got := f.request(t, http.MethodGet, "/api/v1/monitoring?token="+live.Value, "")
		assert.Equal(t, want.StatusCode, got.StatusCode)
		assert.Equal(t, want.GetString(), got.GetString())
	})
	t.Run("other methods and paths with a valid token", func(t *testing.T) {
		assertAnswersAsUnknownRoute(t, f, http.MethodPost, "/api/v1/monitoring", "Bearer "+live.Value)
		assertAnswersAsUnknownRoute(t, f, http.MethodDelete, "/api/v1/monitoring", "Bearer "+live.Value)
		assertAnswersAsUnknownRoute(t, f, http.MethodGet, "/api/v1/monitoring/servers", "Bearer "+live.Value)
		assertAnswersAsUnknownRoute(t, f, http.MethodGet, "/api/v1/monitoring/servers", "")
	})
	t.Run("the live token is admitted", func(t *testing.T) {
		f.report(t, live.Value)
	})
}

func TestMonitoringIsInvisibleWhileTheConfigurationDisablesIt(t *testing.T) {
	t.Parallel()
	f := setupMonitoringFixture(t, "mon-off", false)
	TagTest(t, "GET", "/api/v1/monitoring", e2etesting.CategorySecurity, e2etesting.ValueHigh)

	resp, err := f.admin.Post("/api/v1/admin/monitoring-tokens", map[string]any{"name": "blocked"})
	require.NoError(t, err)
	assert.Equal(t, http.StatusConflict, resp.StatusCode, resp.GetString())

	value := "brthmon_left-over-from-when-it-was-enabled"
	sum := monitoringTokenHash(value)
	require.NoError(t, f.app.DB.Create(&monitoring.Token{Name: "left over", TokenPrefix: "brthmon_left-ove", TokenHash: sum, CreatedByUserID: f.adminID}).Error)

	assertAnswersAsUnknownRoute(t, f, http.MethodGet, "/api/v1/monitoring", "Bearer "+value)
	assertAnswersAsUnknownRoute(t, f, http.MethodGet, "/api/v1/monitoring", "")

	listResp, err := f.admin.Get("/api/v1/admin/monitoring-tokens")
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, listResp.StatusCode, listResp.GetString())
	var list response.Response[monitoring.TokenList]
	require.NoError(t, listResp.GetJSON(&list))
	assert.False(t, list.Data.Enabled)
}

func TestMonitoringReportsNamesAndStatesOnly(t *testing.T) {
	t.Parallel()
	f := setupMonitoringFixture(t, "mon-report", true)
	TagTest(t, "GET", "/api/v1/monitoring", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	healthyAgent, healthy := f.app.CreateTestServerWithAgent(t, "mon-report-alpha")
	healthyAgent.RegisterJSONHandler("/api/stacks", []map[string]any{
		{"name": "proxy", "path": "/opt/stacks/proxy-secret-path", "status": "healthy", "is_healthy": true},
		{"name": "tunnel", "path": "/opt/stacks/tunnel-secret-path", "status": "starting", "is_healthy": false},
	})
	brokenAgent, broken := f.app.CreateTestServerWithAgent(t, "mon-report-bravo")
	brokenAgent.SetError(http.StatusInternalServerError, "agent-error-text-must-not-leak")
	_, inactive := f.app.CreateTestServerWithAgent(t, "mon-report-charlie")
	require.NoError(t, f.app.DB.Model(&server.Server{}).Where("id = ?", inactive.ID).Update("is_active", false).Error)

	nextRun := time.Now().Add(time.Hour).UTC().Truncate(time.Second)
	job := schedules.Job{
		OwnerUserID: f.adminID, Name: "patch core", CronExpression: "0 3 * * 0",
		Timezone: "UTC", NextRunAt: &nextRun,
		Targets: []schedules.JobTarget{
			{ServerID: healthy.ID, StackName: "proxy", Position: 0},
			{ServerID: broken.ID, StackName: "tunnel", Position: 1},
		},
	}
	require.NoError(t, f.app.DB.Create(&job).Error)
	finished := time.Now().Add(-time.Hour).UTC().Truncate(time.Second)
	require.NoError(t, f.app.DB.Create(&schedules.Run{JobID: job.ID, ScheduledFor: finished.Add(-time.Minute), StartedAt: finished.Add(-time.Minute), FinishedAt: &finished, Outcome: schedules.RunSucceeded}).Error)
	require.NoError(t, f.app.DB.Create(&schedules.Run{JobID: job.ID, ScheduledFor: finished, StartedAt: finished, FinishedAt: &finished, Outcome: schedules.RunFailed, Reason: "run-reason-must-not-leak"}).Error)

	for _, container := range []string{"proxy-nginx-1", "proxy-fail2ban-1"} {
		require.NoError(t, f.app.DB.Create(&imageupdates.ContainerImageUpdate{
			ServerID: healthy.ID, StackName: "proxy", ContainerName: container,
			CurrentImageName: "registry.example/image-name-must-not-leak:1", UpdateAvailable: true,
		}).Error)
	}
	require.NoError(t, f.app.DB.Create(&imageupdates.ContainerImageUpdate{
		ServerID: healthy.ID, StackName: "tunnel", ContainerName: "tunnel-1",
		CurrentImageName: "registry.example/current:1", UpdateAvailable: false,
	}).Error)

	scanned := time.Now().Add(-2 * time.Hour).UTC().Truncate(time.Second)
	older := vulnscan.ImageScan{ServerID: healthy.ID, StackName: "proxy", Status: vulnscan.ScanStatusCompleted, StartedAt: scanned.Add(-time.Hour), CompletedAt: &scanned}
	require.NoError(t, f.app.DB.Create(&older).Error)
	latest := vulnscan.ImageScan{ServerID: healthy.ID, StackName: "proxy", Status: vulnscan.ScanStatusCompleted, StartedAt: scanned, CompletedAt: &scanned}
	require.NoError(t, f.app.DB.Create(&latest).Error)
	running := vulnscan.ImageScan{ServerID: healthy.ID, StackName: "proxy", Status: vulnscan.ScanStatusRunning, StartedAt: time.Now()}
	require.NoError(t, f.app.DB.Create(&running).Error)
	for i, severity := range []string{vulnscan.VulnSeverityCritical, vulnscan.VulnSeverityHigh, vulnscan.VulnSeverityHigh, vulnscan.VulnSeverityLow} {
		require.NoError(t, f.app.DB.Create(&vulnscan.ImageVulnerability{ScanID: latest.ID, ImageName: "img", VulnerabilityID: fmt.Sprintf("CVE-%d", i), Severity: severity, Package: "pkg"}).Error)
	}
	require.NoError(t, f.app.DB.Create(&vulnscan.ImageVulnerability{ScanID: older.ID, ImageName: "img", VulnerabilityID: "CVE-old", Severity: vulnscan.VulnSeverityCritical, Package: "pkg"}).Error)
	require.NoError(t, f.app.DB.Create(&vulnscan.ImageVulnerability{ScanID: running.ID, ImageName: "img", VulnerabilityID: "CVE-new", Severity: vulnscan.VulnSeverityCritical, Package: "pkg"}).Error)

	token := f.createToken(t, "uptime")
	resp := f.request(t, http.MethodGet, "/api/v1/monitoring", "Bearer "+token.Value)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	var body response.Response[monitoring.Report]
	require.NoError(t, resp.GetJSON(&body))
	report := body.Data

	assert.WithinDuration(t, time.Now(), report.Servers.CollectedAt, time.Minute)
	assert.Equal(t, []monitoring.ServerStatus{
		{Name: "mon-report-alpha", State: monitoring.ServerReachable, Stacks: []monitoring.StackStatus{{Name: "proxy", Status: "healthy", Healthy: true}, {Name: "tunnel", Status: "starting", Healthy: false}}},
		{Name: "mon-report-bravo", State: monitoring.ServerUnreachable},
		{Name: "mon-report-charlie", State: monitoring.ServerInactive},
	}, report.Servers.Servers)

	require.Len(t, report.ScheduledJobs, 1)
	assert.Equal(t, "patch core", report.ScheduledJobs[0].Name)
	assert.Equal(t, []schedules.JobTargetStatus{
		{Server: "mon-report-alpha", Stack: "proxy"},
		{Server: "mon-report-bravo", Stack: "tunnel"},
	}, report.ScheduledJobs[0].Targets)
	assert.False(t, report.ScheduledJobs[0].Paused)
	require.NotNil(t, report.ScheduledJobs[0].NextRunAt)
	assert.True(t, nextRun.Equal(*report.ScheduledJobs[0].NextRunAt))
	require.NotNil(t, report.ScheduledJobs[0].LastRun)
	assert.Equal(t, schedules.RunFailed, report.ScheduledJobs[0].LastRun.Outcome)

	assert.Equal(t, []imageupdates.StackUpdateCount{{Server: "mon-report-alpha", Stack: "proxy", Containers: 2}}, report.ImageUpdates)

	require.Len(t, report.Vulnerabilities, 1)
	assert.Equal(t, "mon-report-alpha", report.Vulnerabilities[0].Server)
	assert.Equal(t, "proxy", report.Vulnerabilities[0].Stack)
	assert.Equal(t, 1, report.Vulnerabilities[0].Critical)
	assert.Equal(t, 2, report.Vulnerabilities[0].High)
	assert.True(t, scanned.Equal(report.Vulnerabilities[0].ScannedAt))

	raw := resp.GetString()
	for _, srv := range []*server.Server{healthy, broken, inactive} {
		var stored server.Server
		require.NoError(t, f.app.DB.First(&stored, srv.ID).Error)
		assert.NotContains(t, raw, stored.Host)
		assert.NotContains(t, raw, fmt.Sprintf(":%d", stored.Port))
	}
	for _, secret := range []string{"secret-path", "agent-error-text-must-not-leak", "run-reason-must-not-leak", "image-name-must-not-leak", "mon-report-admin", token.Value} {
		assert.NotContains(t, raw, secret)
	}

	var stored monitoring.Token
	require.NoError(t, f.app.DB.First(&stored, token.Token.ID).Error)
	assert.NotNil(t, stored.LastUsedAt)
}

func TestMonitoringCollectsFromAgentsAtMostOncePerInterval(t *testing.T) {
	t.Parallel()
	f := setupMonitoringFixture(t, "mon-cache", true)
	TagTest(t, "GET", "/api/v1/monitoring", e2etesting.CategoryEdgeCase, e2etesting.ValueMedium)

	agent, _ := f.app.CreateTestServerWithAgent(t, "mon-cache-alpha")
	agent.RegisterJSONHandler("/api/stacks", []map[string]any{{"name": "proxy", "is_healthy": true}})
	token := f.createToken(t, "cache")

	first := f.report(t, token.Value)
	agent.RegisterJSONHandler("/api/stacks", []map[string]any{{"name": "proxy", "is_healthy": false}})
	second := f.report(t, token.Value)

	assert.Len(t, agent.CallsMatching(http.MethodGet, "/api/stacks"), 1)
	assert.Equal(t, first.Servers, second.Servers)
}

func TestMonitoringTokenManagementIsAdminOnlyAndAudited(t *testing.T) {
	t.Parallel()
	f := setupMonitoringFixture(t, "mon-admin", true)
	TagTest(t, "POST", "/api/v1/admin/monitoring-tokens", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	_, srv := f.app.CreateTestServerWithAgent(t, "mon-admin-alpha")
	member := setupDoubleScopeFixture(t, f.app, f.admin, "mon-admin-member", permnames.StacksRead, srv.ID)
	memberClient := f.app.HTTPClient.WithBearerToken(member.userJWT)
	adminKeyClient := f.app.HTTPClient.WithBearerToken(f.apiKey)

	created := f.createToken(t, "grafana")
	assert.True(t, strings.HasPrefix(created.Value, "brthmon_"))
	assert.True(t, strings.HasPrefix(created.Value, created.Token.TokenPrefix))
	assert.Equal(t, "mon-admin-admin", created.Token.CreatedBy)

	for _, client := range []*e2etesting.HTTPClient{memberClient, adminKeyClient} {
		for _, attempt := range []func() (*e2etesting.Response, error){
			func() (*e2etesting.Response, error) { return client.Get("/api/v1/admin/monitoring-tokens") },
			func() (*e2etesting.Response, error) {
				return client.Post("/api/v1/admin/monitoring-tokens", map[string]any{"name": "sneaky"})
			},
			func() (*e2etesting.Response, error) {
				return client.Delete(fmt.Sprintf("/api/v1/admin/monitoring-tokens/%d", created.Token.ID))
			},
		} {
			resp, err := attempt()
			require.NoError(t, err)
			assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())
		}
	}

	listResp, err := f.admin.Get("/api/v1/admin/monitoring-tokens")
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, listResp.StatusCode, listResp.GetString())
	assert.NotContains(t, listResp.GetString(), created.Value)
	var list response.Response[monitoring.TokenList]
	require.NoError(t, listResp.GetJSON(&list))
	assert.True(t, list.Data.Enabled)
	require.Len(t, list.Data.Tokens, 1)
	assert.Equal(t, "grafana", list.Data.Tokens[0].Name)

	resp, err := f.admin.Delete(fmt.Sprintf("/api/v1/admin/monitoring-tokens/%d", created.Token.ID))
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	resp, err = f.admin.Delete(fmt.Sprintf("/api/v1/admin/monitoring-tokens/%d", created.Token.ID))
	require.NoError(t, err)
	assert.Equal(t, http.StatusNotFound, resp.StatusCode, resp.GetString())

	for _, eventType := range []string{security.EventMonitoringTokenCreated, security.EventMonitoringTokenRevoked} {
		var audited int64
		require.NoError(t, f.app.DB.Model(&security.SecurityAuditLog{}).
			Where("event_type = ? AND target_id = ? AND actor_user_id = ?", eventType, created.Token.ID, f.adminID).
			Count(&audited).Error)
		assert.Equal(t, int64(1), audited, eventType)
	}

	var remaining int64
	require.NoError(t, f.app.DB.Unscoped().Model(&monitoring.Token{}).Count(&remaining).Error)
	assert.Zero(t, remaining)
}
