package vulnscan

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"berth/internal/domain/server"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var pollResultsDBCounter atomic.Int64

type stubServers struct{}

func (stubServers) GetServer(id uint) (*server.Server, error) {
	return &server.Server{}, nil
}

type stubAgent struct{ body string }

func (a stubAgent) MakeRequest(context.Context, *server.Server, string, string, any) (*http.Response, error) {
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(a.body))}, nil
}

func agentImage(name, status, errorText string, vulnerabilityIDs ...string) AgentImageResult {
	result := AgentImageResult{ImageName: name, Status: status, Error: errorText, ScannedAt: time.Now()}
	for _, id := range vulnerabilityIDs {
		result.Vulnerabilities = append(result.Vulnerabilities, AgentVulnerability{ID: id, Severity: VulnSeverityHigh, Package: "pkg"})
	}
	return result
}

func pollWithResults(t *testing.T, results ...AgentImageResult) (*ImageScan, *gorm.DB) {
	t.Helper()
	dsn := fmt.Sprintf("file:poll_results_test_%d?mode=memory&cache=shared", pollResultsDBCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&server.Server{}, &ImageScan{}, &ImageVulnerability{}, &ScanScope{}, &ScanServiceImage{}, &ScanImageFailure{}))
	scan := &ImageScan{ServerID: 1, StackName: "web", AgentScanID: "agent-scan", Status: ScanStatusRunning, TotalImages: len(results), StartedAt: time.Now()}
	require.NoError(t, db.Create(scan).Error)
	completed := time.Now()
	body, err := json.Marshal(AgentScanResponse{
		ID: "agent-scan", StackName: "web", Status: ScanStatusCompleted, TotalImages: len(results), ScannedImages: len(results),
		StartedAt: scan.StartedAt, CompletedAt: &completed, Results: results,
	})
	require.NoError(t, err)
	service := NewService(db, stubServers{}, stubAgent{body: string(body)}, nil, zap.NewNop())
	require.NoError(t, service.PollScan(context.Background(), scan))
	var stored ImageScan
	require.NoError(t, db.Preload("Vulnerabilities").Preload("Scopes").Preload("FailedImages").First(&stored, scan.ID).Error)
	return &stored, db
}

func scopeNames(scan *ImageScan) []string {
	names := []string{}
	for _, scope := range scan.Scopes {
		names = append(names, scope.ImageName)
	}
	return names
}

func TestPollRecordsAFullyScannedStackAsCompleted(t *testing.T) {
	scan, _ := pollWithResults(t,
		agentImage("nginx:1", "completed", "", "CVE-1"),
		agentImage("redis:7", "completed", "", "CVE-2"),
	)
	require.Equal(t, ScanStatusCompleted, scan.Status)
	require.Equal(t, 2, scan.ScannedImages)
	require.ElementsMatch(t, []string{"nginx:1", "redis:7"}, scopeNames(scan))
	require.Len(t, scan.Vulnerabilities, 2)
	require.Empty(t, scan.FailedImages)
	require.True(t, scan.FullCoverage)
}

func TestPollRecordsAnImageThatFailedAsNotScanned(t *testing.T) {
	scan, _ := pollWithResults(t,
		agentImage("nginx:1", "completed", "", "CVE-1"),
		agentImage("registry:2", "failed", "scan failed: exit status 1"),
		agentImage("redis:7", "timeout", "context deadline exceeded"),
	)
	require.Equal(t, ScanStatusPartial, scan.Status)
	require.Equal(t, 1, scan.ScannedImages)
	require.Equal(t, []string{"nginx:1"}, scopeNames(scan))
	require.Len(t, scan.Vulnerabilities, 1)
	require.False(t, scan.FullCoverage)
	failures := map[string]ScanImageFailure{}
	for _, failure := range scan.FailedImages {
		failures[failure.ImageName] = failure
	}
	require.Len(t, failures, 2)
	require.Equal(t, "failed", failures["registry:2"].Status)
	require.Equal(t, "scan failed: exit status 1", failures["registry:2"].Error)
	require.Equal(t, "timeout", failures["redis:7"].Status)
}

func TestPollRecordsAScanWhereNoImageWasScannedAsFailed(t *testing.T) {
	scan, _ := pollWithResults(t, agentImage("registry:2", "failed", "scan failed: exit status 1"))
	require.Equal(t, ScanStatusFailed, scan.Status)
	require.Equal(t, 0, scan.ScannedImages)
	require.Empty(t, scan.Scopes)
	require.Len(t, scan.FailedImages, 1)
	require.Contains(t, scan.ErrorMessage, "registry:2")
	require.Contains(t, scan.ErrorMessage, "scan failed: exit status 1")
}

func TestPollTreatsAnUnknownImageStatusAsNotScanned(t *testing.T) {
	scan, _ := pollWithResults(t,
		agentImage("nginx:1", "completed", "", "CVE-1"),
		agentImage("redis:7", "", "", "CVE-2"),
	)
	require.Equal(t, ScanStatusPartial, scan.Status)
	require.Equal(t, []string{"nginx:1"}, scopeNames(scan))
	require.Len(t, scan.Vulnerabilities, 1)
}
