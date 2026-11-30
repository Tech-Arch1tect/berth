package authz

import (
	"net/http"
	"testing"

	"berth/e2e"
	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/rbac/permnames"
)

func TestAuthzStackSecrets(t *testing.T) {
	t.Parallel()
	app := e2e.SetupTestApp(t)
	f := NewAuthzFixture(t, app)
	f.Agent.RegisterJSONHandler("/api/stacks/web/secrets", map[string]any{"secrets": []any{}})

	base := "/api/v1/servers/" + e2e.Itoa(f.Server.ID) + "/stacks/web/secrets"
	routes := []e2etesting.RequestOptions{
		{Method: http.MethodGet, Path: base},
		{Method: http.MethodPut, Path: base + "/db_password", Body: map[string]any{"value": "x"}},
		{Method: http.MethodPost, Path: base + "/db_password/generate"},
		{Method: http.MethodDelete, Path: base + "/db_password"},
	}

	_, jwtManager, _ := f.UserWithRole("secrets-manager", f.Server, permnames.SecretsManage, "web")
	_, jwtOtherStack, _ := f.UserWithRole("secrets-other-stack", f.Server, permnames.SecretsManage, "api-*")
	_, jwtFilesWriter, _ := f.UserWithRole("files-writer", f.Server, permnames.FilesWrite, "*")
	owner, _, _ := f.UserWithRole("secrets-key-owner", f.Server, permnames.SecretsManage, "*")
	keyWithScope := f.APIKeyFor(owner, "secrets-key", []ScopeSpec{
		keyScope(&f.Server.ID, permnames.SecretsManage, "*"),
		keyScope(&f.Server.ID, permnames.StacksRead, "*"),
	})
	filesOwner, _, _ := f.UserWithRole("files-key-owner", f.Server, permnames.FilesWrite, "*")
	keyBeyondOwner := f.APIKeyFor(filesOwner, "beyond-owner-key", []ScopeSpec{
		keyScope(&f.Server.ID, permnames.FilesWrite, "*"),
		keyScope(&f.Server.ID, permnames.StacksRead, "*"),
	})

	for _, route := range routes {
		route := route
		t.Run(route.Method+" "+route.Path, func(t *testing.T) {
			for _, check := range []struct {
				name string
				auth string
				want int
			}{
				{"unauthenticated", "", http.StatusUnauthorized},
				{"files.write only", bearer(jwtFilesWriter), http.StatusForbidden},
				{"secrets.manage on another stack pattern", bearer(jwtOtherStack), http.StatusForbidden},
				{"API key whose owner lacks secrets.manage", bearer(keyBeyondOwner), http.StatusForbidden},
			} {
				opts := route
				assertStatus(t, app, &opts, check.auth, check.want)
			}
			for _, allowed := range []string{bearer(jwtManager), bearer(keyWithScope)} {
				opts := route
				resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
					Method: opts.Method, Path: opts.Path, Body: opts.Body,
					Headers: map[string]string{"Authorization": allowed},
				})
				if err != nil {
					t.Fatal(err)
				}
				if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusUnauthorized {
					t.Fatalf("permitted caller refused with %d: %s", resp.StatusCode, resp.GetString())
				}
			}
		})
	}
}
