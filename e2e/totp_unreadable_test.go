package e2e

import (
	"fmt"
	"testing"

	"berth/internal/domain/auth"
	"berth/internal/domain/auth/totp"
	"berth/internal/pkg/response"

	e2etesting "berth/e2e/internal/harness"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestUnreadableTOTPRecordIsNeverReportedAsDisabled(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)

	admin := &e2etesting.TestUser{Username: "totp_unreadable_admin", Email: "totp_unreadable_admin@example.com", Password: "password123"}
	app.CreateAdminTestUser(t, admin)
	adminToken := app.AuthHelper.JWTLogin(t, admin.Username, admin.Password)

	protected := &e2etesting.TestUser{Username: "totp_unreadable_user", Email: "totp_unreadable_user@example.com", Password: "password123"}
	app.AuthHelper.CreateTestUser(t, protected)
	seedValidTOTPSecret(t, app, protected.ID)

	require.NoError(t, app.DB.Migrator().RenameTable(&totp.TOTPSecret{}, "totp_secrets_unreadable"))

	t.Run("login is refused without any token", func(t *testing.T) {
		TagTest(t, "POST", "/api/v1/auth/login", e2etesting.CategorySecurity, e2etesting.ValueHigh)
		resp, err := app.HTTPClient.Post("/api/v1/auth/login", auth.AuthLoginRequest{
			Username: protected.Username,
			Password: protected.Password,
		})
		require.NoError(t, err)
		assert.Equal(t, 500, resp.StatusCode)
		assert.NotContains(t, resp.GetString(), "token\":")
		assert.Empty(t, resp.Header.Values("Set-Cookie"))

		var body response.ErrorResponseBody
		require.NoError(t, resp.GetJSON(&body))
		assert.False(t, body.Success)
	})

	for _, path := range []string{
		"/api/v1/profile",
		"/api/v1/totp/status",
		"/api/v1/totp/setup",
		"/api/v1/admin/users",
		fmt.Sprintf("/api/v1/admin/users/%d/roles", protected.ID),
	} {
		t.Run("GET "+path+" fails", func(t *testing.T) {
			resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
				Method:  "GET",
				Path:    path,
				Headers: map[string]string{"Authorization": "Bearer " + adminToken},
			})
			require.NoError(t, err)
			assert.Equal(t, 500, resp.StatusCode)
		})
	}
}
