package e2e

import (
	"berth/internal/domain/apikey"
	"berth/internal/domain/auth"
	"berth/internal/domain/rbac"
	"berth/internal/domain/user"
	"berth/internal/pkg/response"
	"net/http"
	"testing"

	e2etesting "berth/e2e/internal/harness"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type (
	UserInfo            = user.UserInfo
	RoleInfo            = user.RoleInfo
	RoleWithPermissions = user.RoleWithPermissions
	PermissionInfo      = user.PermissionInfo
)

type StackPermissionsResponse struct {
	Role            map[string]interface{}   `json:"role"`
	Servers         []map[string]interface{} `json:"servers"`
	Permissions     []PermissionInfo         `json:"permissions"`
	PermissionRules []map[string]interface{} `json:"permissionRules"`
}

func TestRBACUsersEndpointsJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "rbacadminuser",
		Email:    "rbacadminuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	t.Run("GET /api/v1/admin/users returns users list", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/users", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/users",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var usersResp response.Response[rbac.ListUsersData]
		require.NoError(t, resp.GetJSON(&usersResp))
		assert.NotEmpty(t, usersResp.Data.Users)
	})

	var createdUserID uint

	t.Run("POST /api/v1/admin/users creates new user", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/users", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/users",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"username":         "testcreateduser",
				"email":            "testcreateduser@example.com",
				"password":         "SecurePassword123!",
				"password_confirm": "SecurePassword123!",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 201, resp.StatusCode)

		var createResp response.Response[UserInfo]
		require.NoError(t, resp.GetJSON(&createResp))
		assert.True(t, createResp.Success)
		assert.Equal(t, "testcreateduser", createResp.Data.Username)
		assert.Equal(t, "testcreateduser@example.com", createResp.Data.Email)
		createdUserID = createResp.Data.ID
	})

	t.Run("POST /api/v1/admin/users returns 400 for duplicate user", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/users", e2etesting.CategoryValidation, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/users",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"username":         "testcreateduser",
				"email":            "testcreateduser@example.com",
				"password":         "SecurePassword123!",
				"password_confirm": "SecurePassword123!",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})

	t.Run("GET /api/v1/admin/users/:id/roles returns user roles", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/users/:id/roles", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/users/" + Itoa(createdUserID) + "/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var rolesResp response.Response[rbac.GetUserRolesData]
		require.NoError(t, resp.GetJSON(&rolesResp))
		assert.Equal(t, "testcreateduser", rolesResp.Data.User.Username)
		assert.NotEmpty(t, rolesResp.Data.AllRoles)
	})

	t.Run("GET /api/v1/admin/users/:id/roles returns 404 for non-existent user", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/users/:id/roles", e2etesting.CategoryErrorHandler, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/users/99999/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 404, resp.StatusCode)
	})
}

func TestRBACRolesEndpointsJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "rbacroleuser",
		Email:    "rbacroleuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	t.Run("GET /api/v1/admin/roles returns roles list", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/roles", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var rolesResp response.Response[rbac.ListRolesData]
		require.NoError(t, resp.GetJSON(&rolesResp))
		assert.NotEmpty(t, rolesResp.Data.Roles)

		var hasAdmin bool
		for _, role := range rolesResp.Data.Roles {
			if role.Name == "admin" {
				hasAdmin = true
				assert.True(t, role.IsAdmin)
			}
		}
		assert.True(t, hasAdmin, "admin role should exist")
	})

	var createdRoleID uint

	t.Run("POST /api/v1/admin/roles creates new role", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/roles", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"name":        "testrole",
				"description": "Test role for E2E tests",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 201, resp.StatusCode)

		var createResp response.Response[RoleWithPermissions]
		require.NoError(t, resp.GetJSON(&createResp))
		assert.True(t, createResp.Success)
		assert.Equal(t, "testrole", createResp.Data.Name)
		assert.Equal(t, "Test role for E2E tests", createResp.Data.Description)
		assert.False(t, createResp.Data.IsAdmin)
		createdRoleID = createResp.Data.ID
	})

	t.Run("PUT /api/v1/admin/roles/:id updates role", func(t *testing.T) {
		TagTest(t, "PUT", "/api/v1/admin/roles/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "PUT",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRoleID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"name":        "testrole-updated",
				"description": "Updated description",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var updateResp response.Response[RoleWithPermissions]
		require.NoError(t, resp.GetJSON(&updateResp))
		assert.True(t, updateResp.Success)
		assert.Equal(t, "testrole-updated", updateResp.Data.Name)
		assert.Equal(t, "Updated description", updateResp.Data.Description)
	})

	t.Run("DELETE /api/v1/admin/roles/:id deletes role", func(t *testing.T) {
		TagTest(t, "DELETE", "/api/v1/admin/roles/:id", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "DELETE",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRoleID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var deleteResp response.Response[rbac.MessageData]
		require.NoError(t, resp.GetJSON(&deleteResp))
		assert.True(t, deleteResp.Success)
	})
}

func TestRBACAssignRevokeRoleJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	adminUser := &e2etesting.TestUser{
		Username: "rbacassignadmin",
		Email:    "rbacassignadmin@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, adminUser)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: adminUser.Username,
		Password: adminUser.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	createResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: "POST",
		Path:   "/api/v1/admin/users",
		Headers: map[string]string{
			"Authorization": "Bearer " + token,
			"Content-Type":  "application/json",
		},
		Body: map[string]interface{}{
			"username":         "assigntestuser",
			"email":            "assigntestuser@example.com",
			"password":         "SecurePassword123!",
			"password_confirm": "SecurePassword123!",
		},
	})
	require.NoError(t, err)
	require.Equal(t, 201, createResp.StatusCode)

	var createUserResp response.Response[UserInfo]
	require.NoError(t, createResp.GetJSON(&createUserResp))
	createdUser := createUserResp.Data

	roleResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: "POST",
		Path:   "/api/v1/admin/roles",
		Headers: map[string]string{
			"Authorization": "Bearer " + token,
			"Content-Type":  "application/json",
		},
		Body: map[string]interface{}{
			"name":        "assigntestrole",
			"description": "Test role for assignment",
		},
	})
	require.NoError(t, err)
	require.Equal(t, 201, roleResp.StatusCode)

	var createRoleResp response.Response[RoleWithPermissions]
	require.NoError(t, roleResp.GetJSON(&createRoleResp))
	createdRole := createRoleResp.Data

	t.Run("POST /api/v1/admin/users/assign-role assigns role to user", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/users/assign-role", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/users/assign-role",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"user_id": createdUser.ID,
				"role_id": createdRole.ID,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var assignResp response.Response[rbac.MessageData]
		require.NoError(t, resp.GetJSON(&assignResp))
		assert.True(t, assignResp.Success)
	})

	t.Run("POST /api/v1/admin/users/revoke-role revokes role from user", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/users/revoke-role", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/users/revoke-role",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"user_id": createdUser.ID,
				"role_id": createdRole.ID,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var revokeResp response.Response[rbac.MessageData]
		require.NoError(t, resp.GetJSON(&revokeResp))
		assert.True(t, revokeResp.Success)
	})
}

func TestRBACStackPermissionsJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "rbacstackpermuser",
		Email:    "rbacstackpermuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	roleResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: "POST",
		Path:   "/api/v1/admin/roles",
		Headers: map[string]string{
			"Authorization": "Bearer " + token,
			"Content-Type":  "application/json",
		},
		Body: map[string]interface{}{
			"name":        "stackpermtestrole",
			"description": "Role for stack permission tests",
		},
	})
	require.NoError(t, err)
	require.Equal(t, 201, roleResp.StatusCode)

	var createRoleResp response.Response[RoleWithPermissions]
	require.NoError(t, roleResp.GetJSON(&createRoleResp))
	createdRole := createRoleResp.Data

	t.Run("GET /api/v1/admin/roles/:roleId/stack-permissions returns stack permissions", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var stackPermResp response.Response[rbac.ListRoleStackPermissionsData]
		require.NoError(t, resp.GetJSON(&stackPermResp))
		assert.True(t, stackPermResp.Success)
		assert.NotEmpty(t, stackPermResp.Data.Role.Name)
		assert.NotNil(t, stackPermResp.Data.Permissions)
	})

	t.Run("GET /api/v1/admin/roles/:roleId/stack-permissions returns 400 for admin role", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryValidation, e2etesting.ValueMedium)
		rolesResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)

		var roles response.Response[rbac.ListRolesData]
		require.NoError(t, rolesResp.GetJSON(&roles))

		var adminRoleID uint
		for _, role := range roles.Data.Roles {
			if role.IsAdmin {
				adminRoleID = role.ID
				break
			}
		}
		require.NotZero(t, adminRoleID, "admin role should exist")

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles/" + Itoa(adminRoleID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})

	mockAgent, testServer := app.CreateTestServerWithAgent(t, "rbac-stackperm-server")
	mockAgent.RegisterJSONHandler("/api/health", map[string]string{"status": "ok"})

	permResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method: "GET",
		Path:   "/api/v1/admin/permissions",
		Headers: map[string]string{
			"Authorization": "Bearer " + token,
		},
	})
	require.NoError(t, err)
	require.Equal(t, 200, permResp.StatusCode)

	var permList response.Response[rbac.ListPermissionsData]
	require.NoError(t, permResp.GetJSON(&permList))
	require.True(t, permList.Success)
	require.NotEmpty(t, permList.Data.Permissions, "should have permissions")
	testPermissionID := permList.Data.Permissions[0].ID

	var createdStackPermissionID uint

	t.Run("POST /api/v1/admin/roles/:roleId/stack-permissions creates stack permission", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"server_id":     testServer.ID,
				"permission_id": testPermissionID,
				"stack_pattern": "test-*",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 201, resp.StatusCode)

		var createResp response.Response[rbac.MessageData]
		require.NoError(t, resp.GetJSON(&createResp))
		assert.True(t, createResp.Success)

		getResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		require.Equal(t, 200, getResp.StatusCode)

		var stackPermResp response.Response[rbac.ListRoleStackPermissionsData]
		require.NoError(t, getResp.GetJSON(&stackPermResp))
		require.NotEmpty(t, stackPermResp.Data.PermissionRules, "should have permission rules")

		createdStackPermissionID = stackPermResp.Data.PermissionRules[0].ID
	})

	t.Run("POST /api/v1/admin/roles/:roleId/stack-permissions requires server_id and permission_id", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryValidation, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"stack_pattern": "test-*",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})

	t.Run("POST /api/v1/admin/roles/:roleId/stack-permissions rejects duplicate", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryValidation, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "POST",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
				"Content-Type":  "application/json",
			},
			Body: map[string]interface{}{
				"server_id":     testServer.ID,
				"permission_id": testPermissionID,
				"stack_pattern": "test-*",
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 400, resp.StatusCode)
	})

	putRules := func(t *testing.T, bearer string, roleID uint, rules []map[string]any) *e2etesting.Response {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "PUT",
			Path:   "/api/v1/admin/roles/" + Itoa(roleID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + bearer,
				"Content-Type":  "application/json",
			},
			Body: map[string]any{"rules": rules},
		})
		require.NoError(t, err)
		return resp
	}
	existingRule := map[string]any{"server_id": testServer.ID, "permission_id": testPermissionID, "stack_pattern": "test-*"}

	t.Run("PUT /api/v1/admin/roles/:roleId/stack-permissions changes nothing when a rule is invalid", func(t *testing.T) {
		TagTest(t, "PUT", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryValidation, e2etesting.ValueHigh)
		resp := putRules(t, token, createdRole.ID, []map[string]any{
			{"server_id": testServer.ID, "permission_id": testPermissionID, "stack_pattern": "*"},
			{"server_id": testServer.ID, "permission_id": testPermissionID, "stack_pattern": "bad pattern"},
		})
		require.Equal(t, http.StatusUnprocessableEntity, resp.StatusCode, resp.GetString())
		var rejected response.Response[struct{}]
		require.NoError(t, resp.GetJSON(&rejected))
		require.NotNil(t, rejected.Error)
		assert.Equal(t, map[string]string{"rules.1": apikey.ErrScopeStackPatternInvalidChars.Error()}, rejected.Error.Details)

		kept := putRules(t, token, createdRole.ID, []map[string]any{existingRule})
		require.Equal(t, http.StatusOK, kept.StatusCode, kept.GetString())
		var rules response.Response[[]rbac.StackPermissionRule]
		require.NoError(t, kept.GetJSON(&rules))
		require.Len(t, rules.Data, 1)
		assert.Equal(t, createdStackPermissionID, rules.Data[0].ID, "the unchanged rule keeps its ID")
	})

	t.Run("PUT /api/v1/admin/roles/:roleId/stack-permissions refuses the admin role", func(t *testing.T) {
		TagTest(t, "PUT", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryValidation, e2etesting.ValueHigh)
		rolesResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  "GET",
			Path:    "/api/v1/admin/roles",
			Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		var roles response.Response[rbac.ListRolesData]
		require.NoError(t, rolesResp.GetJSON(&roles))
		for _, role := range roles.Data.Roles {
			if role.IsAdmin {
				resp := putRules(t, token, role.ID, []map[string]any{})
				assert.Equal(t, http.StatusBadRequest, resp.StatusCode, resp.GetString())
				return
			}
		}
		t.Fatal("admin role should exist")
	})

	t.Run("PUT /api/v1/admin/roles/:roleId/stack-permissions is forbidden to non-admins", func(t *testing.T) {
		TagTest(t, "PUT", "/api/v1/admin/roles/:roleId/stack-permissions", e2etesting.CategoryAuthorization, e2etesting.ValueHigh)
		member := &e2etesting.TestUser{Username: "rbac-put-member", Email: "rbac-put-member@example.com", Password: "password123"}
		app.AuthHelper.CreateTestUser(t, member)
		memberToken := app.AuthHelper.JWTLogin(t, member.Username, member.Password)
		resp := putRules(t, memberToken, createdRole.ID, []map[string]any{})
		assert.Equal(t, http.StatusForbidden, resp.StatusCode, resp.GetString())
	})

	t.Run("DELETE /api/v1/admin/roles/:roleId/stack-permissions/:permissionId deletes permission", func(t *testing.T) {
		TagTest(t, "DELETE", "/api/v1/admin/roles/:roleId/stack-permissions/:permissionId", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
		require.NotZero(t, createdStackPermissionID, "stack permission must be created first")

		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "DELETE",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions/" + Itoa(createdStackPermissionID),
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var deleteResp response.Response[rbac.MessageData]
		require.NoError(t, resp.GetJSON(&deleteResp))
		assert.True(t, deleteResp.Success)

		getResp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles/" + Itoa(createdRole.ID) + "/stack-permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		require.Equal(t, 200, getResp.StatusCode)

		var stackPermResp response.Response[rbac.ListRoleStackPermissionsData]
		require.NoError(t, getResp.GetJSON(&stackPermResp))
		assert.Empty(t, stackPermResp.Data.PermissionRules)
	})
}

func TestRBACPermissionsEndpointJWT(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "rbacpermlistuser",
		Email:    "rbacpermlistuser@example.com",
		Password: "password123",
	}
	app.CreateAdminTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	t.Run("GET /api/v1/admin/permissions returns all permissions", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/permissions", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/permissions",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var permResp response.Response[rbac.ListPermissionsData]
		require.NoError(t, resp.GetJSON(&permResp))
		assert.True(t, permResp.Success)
		assert.NotEmpty(t, permResp.Data.Permissions)
	})

	t.Run("GET /api/v1/admin/permissions?type=role filters permissions", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/permissions", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/permissions?type=role",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 200, resp.StatusCode)

		var permResp response.Response[rbac.ListPermissionsData]
		require.NoError(t, resp.GetJSON(&permResp))
		assert.True(t, permResp.Success)

		for _, perm := range permResp.Data.Permissions {
			assert.False(t, perm.IsAPIKeyOnly, "role type filter should exclude API-key-only permissions")
		}
	})
}

func TestRBACEndpointsNoAuth(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	t.Run("GET /api/v1/admin/users requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/users", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/admin/users")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})

	t.Run("GET /api/v1/admin/roles requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/roles", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/admin/roles")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})

	t.Run("GET /api/v1/admin/permissions requires authentication", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/permissions", e2etesting.CategoryNoAuth, e2etesting.ValueLow)
		resp, err := app.HTTPClient.Get("/api/v1/admin/permissions")
		require.NoError(t, err)
		assert.Equal(t, 401, resp.StatusCode)
	})
}

func TestRBACEndpointsNonAdmin(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	user := &e2etesting.TestUser{
		Username: "rbacregularuser",
		Email:    "rbacregularuser@example.com",
		Password: "password123",
	}
	app.AuthHelper.CreateTestUser(t, user)

	loginResp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
		Username: user.Username,
		Password: user.Password,
	})
	require.NoError(t, err)
	require.Equal(t, 200, loginResp.StatusCode)

	var login response.Response[auth.AuthLoginData]
	require.NoError(t, loginResp.GetJSON(&login))
	token := login.Data.AccessToken

	t.Run("GET /api/v1/admin/users returns 403 for non-admin", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/users", e2etesting.CategoryAuthorization, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/users",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 403, resp.StatusCode)
	})

	t.Run("GET /api/v1/admin/roles returns 403 for non-admin", func(t *testing.T) {
		TagTest(t, "GET", "/api/v1/admin/roles", e2etesting.CategoryAuthorization, e2etesting.ValueMedium)
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method: "GET",
			Path:   "/api/v1/admin/roles",
			Headers: map[string]string{
				"Authorization": "Bearer " + token,
			},
		})
		require.NoError(t, err)
		assert.Equal(t, 403, resp.StatusCode)
	})
}
