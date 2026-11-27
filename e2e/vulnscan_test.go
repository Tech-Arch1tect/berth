package e2e

import (
	"fmt"
	"testing"
	"time"

	e2etesting "berth/e2e/internal/harness"
	"berth/internal/domain/vulnscan"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestVulnscanStartScanRejectsMalformedBody(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "vulnscanmalformed", "vulnscanmalformed@example.com", "password123", true)

	TagTest(t, "POST", "/api/v1/servers/:serverid/stacks/:stackname/vulnscan", e2etesting.CategoryValidation, e2etesting.ValueMedium)

	resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
		Method:  "POST",
		Path:    "/api/v1/servers/1/stacks/any-stack/vulnscan",
		RawBody: []byte(`{"services": [`),
		Headers: map[string]string{
			"Authorization": "Bearer " + token,
			"Content-Type":  "application/json",
		},
	})
	require.NoError(t, err)
	assert.Equal(t, 400, resp.StatusCode, "malformed JSON body should be rejected, got: %s", resp.GetString())
}

func TestVulnscanHistoryPagesNewestFirst(t *testing.T) {
	t.Parallel()
	app := SetupTestApp(t)
	token := jwtLogin(t, app, "vulnscanhistory", "vulnscanhistory@example.com", "password123", true)
	srv := app.CreateTestServer(t, "vulnscan-history", "https://127.0.0.1:1")

	TagTest(t, "GET", "/api/v1/servers/:serverid/stacks/:stackname/vulnscan/history", e2etesting.CategoryHappyPath, e2etesting.ValueMedium)

	base := time.Date(2026, 11, 1, 0, 0, 0, 0, time.UTC)
	for index := range 30 {
		scan := &vulnscan.ImageScan{ServerID: srv.ID, StackName: "web", Status: vulnscan.ScanStatusCompleted, StartedAt: base.Add(time.Duration(index) * time.Hour)}
		scan.CreatedAt = scan.StartedAt
		require.NoError(t, app.DB.Create(scan).Error)
	}
	require.NoError(t, app.DB.Create(&vulnscan.ImageScan{ServerID: srv.ID, StackName: "other", Status: vulnscan.ScanStatusCompleted, StartedAt: base}).Error)

	history := func(query string) (total int64, page, pageSize int, started []time.Time) {
		resp, err := app.HTTPClient.Request(&e2etesting.RequestOptions{
			Method:  "GET",
			Path:    fmt.Sprintf("/api/v1/servers/%d/stacks/web/vulnscan/history%s", srv.ID, query),
			Headers: map[string]string{"Authorization": "Bearer " + token},
		})
		require.NoError(t, err)
		require.Equal(t, 200, resp.StatusCode, resp.GetString())
		var body struct {
			Data vulnscan.GetScansHistoryData `json:"data"`
		}
		require.NoError(t, resp.GetJSON(&body))
		for _, row := range body.Data.Scans {
			started = append(started, row.Scan.StartedAt.UTC())
		}
		return body.Data.Total, body.Data.Page, body.Data.PageSize, started
	}

	total, page, pageSize, started := history("?page=2")
	assert.Equal(t, int64(30), total)
	assert.Equal(t, 2, page)
	assert.Equal(t, 25, pageSize)
	require.Len(t, started, 5)
	assert.Equal(t, base.Add(4*time.Hour), started[0], "page 2 should continue from the newest-first order")
	assert.Equal(t, base, started[4])

	_, _, pageSize, started = history("?page_size=500")
	assert.Equal(t, 100, pageSize, "the reported page size must be the one applied")
	assert.Len(t, started, 30)
	assert.Equal(t, base.Add(29*time.Hour), started[0])

	_, page, pageSize, started = history("?page=0&page_size=abc")
	assert.Equal(t, 1, page)
	assert.Equal(t, 25, pageSize)
	assert.Len(t, started, 25)
}
