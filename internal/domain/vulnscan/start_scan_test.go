package vulnscan

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"berth/internal/domain/authz"
	"berth/internal/domain/server"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

type allowAll struct{}

func (allowAll) HasStackPermission(authz.Principal, uint, string, string) (bool, error) {
	return true, nil
}

type replyingAgent struct {
	status int
	body   string
}

func (a replyingAgent) MakeRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return &http.Response{StatusCode: a.status, Body: io.NopCloser(strings.NewReader(a.body))}, nil
}

func startScanAgainst(t *testing.T, agent replyingAgent) (error, ImageScan) {
	t.Helper()
	dsn := fmt.Sprintf("file:start_scan_test_%d?mode=memory&cache=shared", pollResultsDBCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&server.Server{}, &ImageScan{}, &ImageVulnerability{}, &ScanScope{}, &ScanServiceImage{}, &ScanImageFailure{}))
	service := NewService(db, stubServers{}, agent, allowAll{}, zap.NewNop())
	_, startErr := service.StartScan(context.Background(), authz.NewPrincipal(1, true, nil), 1, "web", nil)
	var stored ImageScan
	require.NoError(t, db.First(&stored).Error)
	return startErr, stored
}

func TestStartScanReportsTheAgentsReasonForRefusing(t *testing.T) {
	err, stored := startScanAgainst(t, replyingAgent{status: http.StatusBadRequest, body: `{"error":"no images found in stack 'web'"}`})
	require.True(t, errors.Is(err, ErrScanRequestRejected), "got %v", err)
	require.False(t, errors.Is(err, ErrAgentDispatchFailed))
	require.Contains(t, err.Error(), "no images found in stack 'web'")
	require.Equal(t, ScanStatusFailed, stored.Status)
	require.Equal(t, "no images found in stack 'web'", stored.ErrorMessage)
}

func TestStartScanTreatsOtherAgentFailuresAsDispatchFailures(t *testing.T) {
	for _, agent := range []replyingAgent{
		{status: http.StatusInternalServerError, body: `{"error":"boom"}`},
		{status: http.StatusBadRequest, body: `not json`},
	} {
		err, stored := startScanAgainst(t, agent)
		require.True(t, errors.Is(err, ErrAgentDispatchFailed), "status %d: got %v", agent.status, err)
		require.False(t, errors.Is(err, ErrScanRequestRejected))
		require.Equal(t, ScanStatusFailed, stored.Status)
	}
}

func TestStartScanDispatchFailureCarriesTheAgentsReason(t *testing.T) {
	err, _ := startScanAgainst(t, replyingAgent{status: http.StatusServiceUnavailable, body: `{"error":"grype-scanner unreachable"}`})
	require.True(t, errors.Is(err, ErrAgentDispatchFailed), "got %v", err)
	require.Contains(t, err.Error(), "agent returned status 503: grype-scanner unreachable")

	err, _ = startScanAgainst(t, replyingAgent{status: http.StatusBadGateway, body: `<html>bad gateway</html>`})
	require.True(t, errors.Is(err, ErrAgentDispatchFailed), "got %v", err)
	require.True(t, strings.HasSuffix(err.Error(), "agent returned status 502"), "got %v", err)
}
