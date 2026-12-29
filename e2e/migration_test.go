package e2e

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/apikey"
	"berth/internal/domain/auth"
	"berth/internal/domain/notifications"
	"berth/internal/domain/s3buckets"
	"berth/internal/domain/schedules"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/pkg/config"
	"berth/internal/pkg/crypto"
	"berth/internal/pkg/response"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const (
	migrationPassword    = "a long export password"
	sourceSecret         = "test-encryption-secret-key-32chars!!"
	targetSecret         = "a-different-encryption-secret-for-the-target"
	migrationExportRoute = "/api/v1/admin/migration/export"
	migrationImportRoute = "/api/v1/admin/migration/import"
)

func exportSetup(t *testing.T, client *e2etesting.HTTPClient) []byte {
	t.Helper()
	resp, err := client.Post(migrationExportRoute, map[string]any{"password": migrationPassword})
	require.NoError(t, err)
	require.Equal(t, http.StatusOK, resp.StatusCode, resp.GetString())
	return resp.Body
}

func importSetup(t *testing.T, client *e2etesting.HTTPClient, file []byte, password string) *e2etesting.Response {
	t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	require.NoError(t, form.WriteField("password", password))
	part, err := form.CreateFormFile("backup_file", "berth-backup.json")
	require.NoError(t, err)
	_, err = part.Write(file)
	require.NoError(t, err)
	require.NoError(t, form.Close())
	resp, err := client.Request(&e2etesting.RequestOptions{
		Method: http.MethodPost, Path: migrationImportRoute, RawBody: body.Bytes(), ContentType: form.FormDataContentType(),
	})
	require.NoError(t, err)
	return resp
}

func migrationAdmin(t *testing.T, app *TestApp, name string) *e2etesting.HTTPClient {
	t.Helper()
	admin := &e2etesting.TestUser{Username: name, Email: name + "@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	return app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
}

func createPlainKey(t *testing.T, client *e2etesting.HTTPClient, name string) string {
	t.Helper()
	resp, err := client.Post("/api/v1/api-keys", map[string]any{"name": name})
	require.NoError(t, err)
	var key response.Response[apikey.CreateAPIKeyData]
	require.NoError(t, resp.GetJSON(&key))
	require.NotEmpty(t, key.Data.PlainKey)
	scoped, err := client.Post("/api/v1/api-keys/"+Itoa(key.Data.APIKey.ID)+"/scopes", map[string]any{"stack_pattern": "*", "permission": "servers.read"})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, scoped.StatusCode, scoped.GetString())
	return key.Data.PlainKey
}

func statusOf(t *testing.T, client *e2etesting.HTTPClient, path string) int {
	t.Helper()
	resp, err := client.Get(path)
	require.NoError(t, err)
	return resp.StatusCode
}

func TestMigrationMovesTheWholeSetupToAnotherBerth(t *testing.T) {
	t.Parallel()
	TagTest(t, "POST", migrationExportRoute, e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
	TagTest(t, "POST", migrationImportRoute, e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	source := SetupTestApp(t)
	target := SetupTestAppWithConfig(t, func(cfg *config.Config) { cfg.Custom.EncryptionSecret = targetSecret })
	sourceAdmin := migrationAdmin(t, source, "source-admin")
	targetAdmin := migrationAdmin(t, target, "target-admin")
	sourceKey := createPlainKey(t, sourceAdmin, "deploy")

	encrypt := func(value string) string {
		encrypted, err := crypto.NewCrypto(sourceSecret).Encrypt(value)
		require.NoError(t, err)
		return encrypted
	}
	bucket := s3buckets.S3Bucket{Label: "offsite", Endpoint: "s3.example.com", Region: "eu", BucketName: "backups", AccessKeyID: "id", SecretKey: encrypt("bucket-secret")}
	require.NoError(t, source.DB.Create(&bucket).Error)
	agent, live := source.CreateTestServerWithAgent(t, "live")
	agent.RegisterJSONHandler("/api/stacks", []map[string]any{{"name": "web", "status": "healthy", "is_healthy": true}})
	require.NoError(t, source.DB.Model(live).Update("s3_bucket_id", bucket.ID).Error)
	idle := source.CreateTestServer(t, "idle", "https://idle.example.com:8443")
	require.NoError(t, source.DB.Model(idle).Updates(map[string]any{"is_active": false, "skip_ssl_verification": false, "backups_enabled": false}).Error)
	require.NoError(t, source.DB.Create(&server.ServerRegistryCredential{ServerID: live.ID, StackPattern: "*", RegistryURL: "ghcr.io", Username: "bot", Password: encrypt("registry-secret")}).Error)
	destination := notifications.Destination{Name: "ops", Kind: "webhook", EmailAddresses: []string{"ops@example.com"}, WebhookURL: encrypt("https://hooks.example.com/x"), CreatedByUserID: 1}
	require.NoError(t, source.DB.Create(&destination).Error)
	nextRun := time.Now().Add(-time.Minute)
	require.NoError(t, source.DB.Create(&schedules.Job{
		OwnerUserID: 1, Name: "nightly", CronExpression: "0 3 * * *", Timezone: "UTC", NextRunAt: &nextRun,
		Targets:      []schedules.JobTarget{{ServerID: live.ID, StackName: "web", Steps: []schedules.JobStep{{Type: "operation", Operation: "pull", Services: []string{"app"}}}}},
		Destinations: []schedules.JobDestination{{DestinationID: destination.ID}},
	}).Error)

	imported := importSetup(t, targetAdmin, exportSetup(t, sourceAdmin), migrationPassword)
	require.Equal(t, http.StatusOK, imported.StatusCode, imported.GetString())
	assert.NotContains(t, imported.GetString(), sourceSecret)

	decrypt := func(value string) string {
		plain, err := crypto.NewCrypto(targetSecret).Decrypt(value)
		require.NoError(t, err)
		return plain
	}
	var movedIdle server.Server
	require.NoError(t, target.DB.First(&movedIdle, idle.ID).Error)
	assert.False(t, movedIdle.IsActive)
	require.NotNil(t, movedIdle.SkipSSLVerification)
	assert.False(t, *movedIdle.SkipSSLVerification)
	assert.False(t, movedIdle.BackupsEnabled)

	var movedLive server.Server
	require.NoError(t, target.DB.First(&movedLive, live.ID).Error)
	assert.Equal(t, "test-access-token", decrypt(movedLive.AccessToken))
	assert.Equal(t, "test-backup-password", decrypt(movedLive.BackupPassword))
	assert.True(t, movedLive.BackupsEnabled)
	require.NotNil(t, movedLive.S3BucketID)
	assert.Equal(t, bucket.ID, *movedLive.S3BucketID)
	assert.NotEmpty(t, movedLive.AgentCertFingerprint)

	var movedBucket s3buckets.S3Bucket
	require.NoError(t, target.DB.First(&movedBucket, bucket.ID).Error)
	assert.Equal(t, "bucket-secret", decrypt(movedBucket.SecretKey))
	var movedCredential server.ServerRegistryCredential
	require.NoError(t, target.DB.Where("username = ?", "bot").First(&movedCredential).Error)
	assert.Equal(t, "registry-secret", decrypt(movedCredential.Password))
	var movedDestination notifications.Destination
	require.NoError(t, target.DB.First(&movedDestination, destination.ID).Error)
	assert.Equal(t, "https://hooks.example.com/x", decrypt(movedDestination.WebhookURL))
	assert.Equal(t, []string{"ops@example.com"}, movedDestination.EmailAddresses)

	var job schedules.Job
	require.NoError(t, target.DB.Preload("Targets.Steps").Preload("Destinations").Where("name = ?", "nightly").First(&job).Error)
	assert.NotNil(t, job.PausedAt, "two berths must not both run the same schedule")
	assert.Nil(t, job.NextRunAt)
	require.Len(t, job.Targets, 1)
	require.Len(t, job.Targets[0].Steps, 1)
	assert.Equal(t, []string{"app"}, job.Targets[0].Steps[0].Services)
	assert.Len(t, job.Destinations, 1)

	assert.Equal(t, http.StatusOK, statusOf(t, target.HTTPClient.WithBearerToken(sourceKey), "/api/v1/servers"))
	time.Sleep(1100 * time.Millisecond)
	moved := target.SessionHelper.SimulateLogin(t, target.AuthHelper, "source-admin", "password123")
	stacks, err := moved.Get("/api/v1/servers/" + Itoa(live.ID) + "/stacks")
	require.NoError(t, err)
	assert.Equal(t, http.StatusOK, stacks.StatusCode, stacks.GetString())
	assert.Contains(t, stacks.GetString(), `"web"`)
}

func TestMigrationImportEndsAccessGivenOutBefore(t *testing.T) {
	t.Parallel()
	TagTest(t, "POST", migrationImportRoute, e2etesting.CategorySecurity, e2etesting.ValueHigh)

	source := SetupTestApp(t)
	target := SetupTestApp(t)
	sourceAdmin := migrationAdmin(t, source, "source-admin")
	migrationAdmin(t, source, "second-admin")

	targetAdmin := migrationAdmin(t, target, "target-admin")
	regular := &e2etesting.TestUser{Username: "regular", Email: "regular@example.com", Password: "password123"}
	target.AuthHelper.CreateTestUser(t, regular)
	loginResp, err := target.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{Username: regular.Username, Password: regular.Password})
	require.NoError(t, err)
	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	session := target.HTTPClient.WithBearerToken(login.Data.AccessToken)
	key := target.HTTPClient.WithBearerToken(createPlainKey(t, session, "old-key"))
	require.Equal(t, http.StatusForbidden, statusOf(t, session, "/api/v1/admin/users"))
	require.Equal(t, http.StatusOK, statusOf(t, key, "/api/v1/servers"))

	imported := importSetup(t, targetAdmin, exportSetup(t, sourceAdmin), migrationPassword)
	require.Equal(t, http.StatusOK, imported.StatusCode, imported.GetString())

	assert.Equal(t, http.StatusUnauthorized, statusOf(t, session, "/api/v1/admin/users"), "an earlier sign-in must not become the user who now has its id")
	assert.Equal(t, http.StatusUnauthorized, statusOf(t, key, "/api/v1/servers"), "an earlier API key must not act as the user who now has its owner's id")
	refresh, err := target.HTTPClient.Post("/api/v1/auth/refresh", auth.AuthRefreshRequest{RefreshToken: login.Data.RefreshToken})
	require.NoError(t, err)
	assert.Equal(t, http.StatusUnauthorized, refresh.StatusCode)

	assert.Len(t, target.Graph.Restart, 1, "berth must restart to drop open connections and running jobs")
	restarted := SetupTestAppWithConfig(t, func(cfg *config.Config) { cfg.Database.DSN = target.Config.Database.DSN })
	assert.Equal(t, http.StatusUnauthorized, statusOf(t, restarted.HTTPClient.WithBearerToken(login.Data.AccessToken), "/api/v1/admin/users"))
}

func migrationAuditEntries(t *testing.T, app *TestApp) []security.SecurityAuditLog {
	t.Helper()
	var entries []security.SecurityAuditLog
	require.NoError(t, app.DB.Where("event_category = ?", "migration").Order("id").Find(&entries).Error)
	for _, entry := range entries {
		assert.Equal(t, security.SeverityCritical, entry.Severity)
		assert.NotEmpty(t, entry.ActorIP)
		assert.NotContains(t, entry.Metadata+entry.FailureReason, migrationPassword)
	}
	return entries
}

func TestMigrationIsWrittenToTheSecurityAuditLog(t *testing.T) {
	t.Parallel()
	TagTest(t, "POST", migrationExportRoute, e2etesting.CategorySecurity, e2etesting.ValueHigh)
	TagTest(t, "POST", migrationImportRoute, e2etesting.CategorySecurity, e2etesting.ValueHigh)
	source, target := SetupTestApp(t), SetupTestApp(t)
	sourceAdmin, targetAdmin := migrationAdmin(t, source, "source-admin"), migrationAdmin(t, target, "target-admin")

	file := exportSetup(t, sourceAdmin)
	require.Equal(t, http.StatusBadRequest, importSetup(t, targetAdmin, file, "not the export password").StatusCode)
	require.Equal(t, http.StatusOK, importSetup(t, targetAdmin, file, migrationPassword).StatusCode)

	exported := migrationAuditEntries(t, source)
	require.Len(t, exported, 1)
	assert.Equal(t, "data.exported", exported[0].EventType)
	assert.True(t, exported[0].Success)
	assert.Equal(t, "source-admin", exported[0].ActorUsername)
	assert.NotNil(t, exported[0].ActorUserID)

	imports := migrationAuditEntries(t, target)
	require.Len(t, imports, 2)
	refused, completed := imports[0], imports[1]
	assert.Equal(t, "data.imported", refused.EventType)
	assert.False(t, refused.Success)
	assert.Equal(t, "The password is wrong or the file is damaged", refused.FailureReason)
	assert.Equal(t, "target-admin", refused.ActorUsername)
	assert.Equal(t, "data.imported", completed.EventType)
	assert.True(t, completed.Success)
	assert.Equal(t, "target-admin", completed.ActorUsername)
	assert.Nil(t, completed.ActorUserID, "the id now belongs to a user from the file")
	assert.Contains(t, completed.Metadata, "berth-backup.json")
	assert.Contains(t, completed.Metadata, `"users_imported":1`)
}

func TestMigrationExportIsWithheldWhenItCannotBeAudited(t *testing.T) {
	t.Parallel()
	TagTest(t, "POST", migrationExportRoute, e2etesting.CategorySecurity, e2etesting.ValueHigh)
	app := SetupTestApp(t)
	admin := migrationAdmin(t, app, "admin")
	require.NoError(t, app.DB.Exec("CREATE TRIGGER refuse BEFORE INSERT ON security_audit_logs BEGIN SELECT RAISE(ABORT, 'refused'); END").Error)

	resp, err := admin.Post(migrationExportRoute, map[string]any{"password": migrationPassword})

	require.NoError(t, err)
	assert.Equal(t, http.StatusInternalServerError, resp.StatusCode)
	assert.NotContains(t, resp.GetString(), `"salt"`)
}

func TestMigrationImportRefusesAWrongPassword(t *testing.T) {
	t.Parallel()
	TagTest(t, "POST", migrationImportRoute, e2etesting.CategoryErrorHandler, e2etesting.ValueHigh)
	app := SetupTestApp(t)
	admin := migrationAdmin(t, app, "admin")

	refused := importSetup(t, admin, exportSetup(t, admin), "not the export password")

	assert.Equal(t, http.StatusBadRequest, refused.StatusCode)
	assert.Contains(t, refused.GetString(), "The password is wrong or the file is damaged")
	assert.Empty(t, app.Graph.Restart)
	assert.Equal(t, http.StatusOK, statusOf(t, admin, "/api/v1/admin/users"))
}
