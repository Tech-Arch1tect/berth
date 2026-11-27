package e2e

import (
	"encoding/json"
	"fmt"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/operationlogs"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestOperationLogResponsesCarryNamesNotNestedRecords(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "oplogshape", "oplogshape@example.com", "password123", true)
	srv := app.CreateTestServer(t, "oplog-shape-server", "https://127.0.0.1:1")
	var userID uint
	require.NoError(t, app.DB.Table("users").Where("username = ?", "oplogshape").Pluck("id", &userID).Error)
	row := &operationlogs.OperationLog{
		UserID: userID, UserName: "oplogshape", ServerID: srv.ID, StackName: "web",
		OperationID: "shape-op", Command: "up", StartTime: time.Now(),
	}
	require.NoError(t, app.DB.Create(row).Error)

	TagTest(t, "GET", "/api/v1/running-operations", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)

	for _, path := range []string{
		"/api/v1/running-operations",
		"/api/v1/operation-logs",
		fmt.Sprintf("/api/v1/operation-logs/%d", row.ID),
		"/api/v1/operation-logs/by-operation-id/shape-op",
		"/api/v1/admin/operation-logs",
		fmt.Sprintf("/api/v1/admin/operation-logs/%d", row.ID),
	} {
		t.Run(path, func(t *testing.T) {
			resp := jwtRequest(t, app, token, "GET", path)
			require.Equal(t, 200, resp.StatusCode, resp.GetString())
			var body any
			require.NoError(t, json.Unmarshal([]byte(resp.GetString()), &body))
			records := operationLogRecords(body)
			require.NotEmpty(t, records, "no operation log records in %s", resp.GetString())
			for _, record := range records {
				assert.NotContains(t, record, "user", "nested user record exposed")
				assert.NotContains(t, record, "server", "nested server record exposed")
				assert.Equal(t, "oplogshape", record["user_name"])
				assert.Equal(t, "oplog-shape-server", record["server_name"])
			}
		})
	}
}

func operationLogRecords(value any) []map[string]any {
	var records []map[string]any
	switch typed := value.(type) {
	case map[string]any:
		if _, ok := typed["operation_id"]; ok {
			return []map[string]any{typed}
		}
		for _, child := range typed {
			records = append(records, operationLogRecords(child)...)
		}
	case []any:
		for _, child := range typed {
			records = append(records, operationLogRecords(child)...)
		}
	}
	return records
}
