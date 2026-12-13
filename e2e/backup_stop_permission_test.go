package e2e

import (
	"net/http"
	"testing"

	"berth/internal/domain/rbac"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestStoppingTheStackForABackupNeedsStacksManage(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "backup-stop-admin", Email: "backup-stop-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "backup-stop-server")
	mockAgent.RegisterJSONHandler("/api/stacks/app/operations", map[string]any{"operationId": "op-1"})

	backupUser := setupDoubleScopeFixture(t, app, adminClient, "backup-stop-user", permnames.BackupsManage, srv.ID)
	restoreUser := setupDoubleScopeFixture(t, app, adminClient, "restore-stop-user", permnames.BackupsRestore, srv.ID)

	start := func(bearer, command string, options ...string) int {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: http.MethodPost, Path: "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/app/operations",
			Body:    map[string]any{"command": command, "options": options},
			Headers: map[string]string{"Authorization": "Bearer " + bearer},
		})
		require.NoError(t, err)
		return resp.StatusCode
	}
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/operations", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	for _, bearer := range []string{backupUser.userJWT, backupUser.plainKey} {
		assert.Equal(t, http.StatusForbidden, start(bearer, "create-backup", "--stop"))
		assert.Equal(t, http.StatusForbidden, start(bearer, "create-backup", "--label", "x", "--pause"))
	}
	for _, bearer := range []string{restoreUser.userJWT, restoreUser.plainKey} {
		assert.Equal(t, http.StatusForbidden, start(bearer, "restore-backup", "--backup-id", "r1", "--stop"))
	}
	mockAgent.AssertNotCalled(t, http.MethodPost, "/operations")

	assert.Equal(t, http.StatusOK, start(backupUser.userJWT, "create-backup", "--label", "x"))
	assert.Equal(t, http.StatusOK, start(restoreUser.userJWT, "restore-backup", "--backup-id", "r1", "--component", "volume:app_data"))

	grantStackPermission(t, adminClient, backupUser.roleID, srv.ID, permnames.StacksManage)
	assert.Equal(t, http.StatusOK, start(backupUser.userJWT, "create-backup", "--stop"))
	assert.Equal(t, http.StatusForbidden, start(backupUser.plainKey, "create-backup", "--stop"))
}

func TestRestoringFilesOrSecretsNeedsTheirOwnPermission(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	admin := &e2etesting.TestUser{Username: "restore-parts-admin", Email: "restore-parts-admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminClient := app.SessionHelper.SimulateLogin(t, app.AuthHelper, admin.Username, admin.Password)
	mockAgent, srv := app.CreateTestServerWithAgent(t, "restore-parts-server")
	mockAgent.RegisterJSONHandler("/api/stacks/app/operations", map[string]any{"operationId": "op-1"})
	user := setupDoubleScopeFixture(t, app, adminClient, "restore-parts-user", permnames.BackupsRestore, srv.ID)

	restore := func(components ...string) int {
		options := []string{"--backup-id", "r1"}
		for _, component := range components {
			options = append(options, "--component", component)
		}
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: http.MethodPost, Path: "/api/v1/servers/" + Itoa(srv.ID) + "/stacks/app/operations",
			Body:    map[string]any{"command": "restore-backup", "options": options},
			Headers: map[string]string{"Authorization": "Bearer " + user.userJWT},
		})
		require.NoError(t, err)
		return resp.StatusCode
	}
	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/operations", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)

	assert.Equal(t, http.StatusForbidden, restore())
	assert.Equal(t, http.StatusForbidden, restore("stack-directory"))
	assert.Equal(t, http.StatusForbidden, restore("volume:app_data", "secrets"))
	mockAgent.AssertNotCalled(t, http.MethodPost, "/operations")
	assert.Equal(t, http.StatusOK, restore("volume:app_data", "bind-mount:/srv/app"))

	grantStackPermission(t, adminClient, user.roleID, srv.ID, permnames.FilesWrite)
	assert.Equal(t, http.StatusOK, restore("stack-directory"))
	assert.Equal(t, http.StatusForbidden, restore("secrets"))
	assert.Equal(t, http.StatusForbidden, restore())

	grantStackPermission(t, adminClient, user.roleID, srv.ID, permnames.SecretsManage)
	assert.Equal(t, http.StatusOK, restore("secrets"))
	assert.Equal(t, http.StatusOK, restore())
}

func grantStackPermission(t *testing.T, adminClient *e2etesting.HTTPClient, roleID, serverID uint, permission string) {
	t.Helper()
	grantStackPatternPermission(t, adminClient, roleID, serverID, permission, "*")
}

func grantStackPatternPermission(t *testing.T, adminClient *e2etesting.HTTPClient, roleID, serverID uint, permission, stackPattern string) {
	t.Helper()
	permsResp, err := adminClient.Get("/api/v1/admin/permissions")
	require.NoError(t, err)
	var permList response.Response[rbac.ListPermissionsData]
	require.NoError(t, permsResp.GetJSON(&permList))
	var permID uint
	for _, p := range permList.Data.Permissions {
		if p.Name == permission {
			permID = p.ID
		}
	}
	resp, err := adminClient.Post("/api/v1/admin/roles/"+Itoa(roleID)+"/stack-permissions", map[string]any{
		"server_id": serverID, "permission_id": permID, "stack_pattern": stackPattern,
	})
	require.NoError(t, err)
	require.Equal(t, http.StatusCreated, resp.StatusCode, resp.GetString())
}
