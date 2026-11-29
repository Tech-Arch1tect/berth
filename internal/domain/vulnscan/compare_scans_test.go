package vulnscan

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/server"

	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

func compareScansWithStatuses(t *testing.T, baseStatus, compareStatus string) error {
	t.Helper()
	dsn := fmt.Sprintf("file:compare_scans_test_%d?mode=memory&cache=shared", pollResultsDBCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&server.Server{}, &ImageScan{}, &ImageVulnerability{}, &ScanScope{}, &ScanServiceImage{}, &ScanImageFailure{}))
	ids := []uint{}
	for _, status := range []string{baseStatus, compareStatus} {
		scan := &ImageScan{ServerID: 1, StackName: "web", Status: status, TotalImages: 1, StartedAt: time.Now(),
			ServiceImages: []ScanServiceImage{{ServiceName: "web", ImageName: "nginx:1"}}}
		require.NoError(t, db.Create(scan).Error)
		ids = append(ids, scan.ID)
	}
	service := NewService(db, stubServers{}, stubAgent{}, allowAll{}, zap.NewNop())
	_, err = service.CompareScans(context.Background(), authz.NewPrincipal(1, true, nil), ids[0], ids[1])
	return err
}

func TestCompareScansRefusesScansWithoutResults(t *testing.T) {
	for _, statuses := range [][2]string{{ScanStatusFailed, ScanStatusPartial}, {ScanStatusCompleted, ScanStatusRunning}} {
		err := compareScansWithStatuses(t, statuses[0], statuses[1])
		require.True(t, errors.Is(err, ErrCompareRequiresScanResults), "%v: got %v", statuses, err)
		require.Contains(t, err.Error(), "completed or partial")
	}
}

func TestCompareScansAcceptsPartialScans(t *testing.T) {
	err := compareScansWithStatuses(t, ScanStatusPartial, ScanStatusCompleted)
	require.False(t, errors.Is(err, ErrCompareRequiresScanResults), "partial scan refused: %v", err)
}
