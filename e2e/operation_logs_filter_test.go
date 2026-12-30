package e2e

import (
	"encoding/json"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/operationlogs"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOperationLogFiltersNarrowTheList(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "oplogfilter", "oplogfilter@example.com", "password123", true)
	srv := app.CreateTestServer(t, "oplog-filter-server", "https://127.0.0.1:1")
	var userID uint
	require.NoError(t, app.DB.Table("users").Where("username = ?", "oplogfilter").Pluck("id", &userID).Error)

	now := time.Now()
	succeeded, failed := true, false
	seed := func(operationID, command string, age time.Duration, success *bool) {
		started := now.Add(-age)
		row := &operationlogs.OperationLog{
			UserID: userID, UserName: "oplogfilter", ServerID: srv.ID, StackName: "web",
			OperationID: operationID, Command: command, StartTime: started, Success: success,
		}
		row.CreatedAt = started
		if success != nil {
			row.EndTime = &started
		}
		require.NoError(t, app.DB.Create(row).Error)
	}
	seed("recent", "up", time.Hour, &succeeded)
	seed("this-week", "stop", 3*24*time.Hour, &failed)
	seed("old", "stop", 30*24*time.Hour, &failed)

	TagTest(t, "GET", "/api/v1/operation-logs", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)
	TagTest(t, "GET", "/api/v1/admin/operation-logs", e2etesting.CategoryHappyPath, e2etesting.ValueHigh)

	for _, path := range []string{"/api/v1/operation-logs", "/api/v1/admin/operation-logs"} {
		for query, want := range map[string][]string{
			"":                           {"recent", "this-week", "old"},
			"?days_back=1":               {"recent"},
			"?days_back=7":               {"recent", "this-week"},
			"?days_back=7&status=failed": {"this-week"},
			"?command=stop":              {"this-week", "old"},
			"?search=recent":             {"recent"},
		} {
			t.Run(path+query, func(t *testing.T) {
				resp := jwtRequest(t, app, token, "GET", path+query)
				require.Equal(t, 200, resp.StatusCode, resp.GetString())
				var body struct {
					Data []struct {
						OperationID string `json:"operation_id"`
					} `json:"data"`
				}
				require.NoError(t, json.Unmarshal([]byte(resp.GetString()), &body))
				got := []string{}
				for _, record := range body.Data {
					got = append(got, record.OperationID)
				}
				assert.Equal(t, want, got)
			})
		}
	}
}
