package vulnscan

import (
	"context"
	"fmt"
	"sort"
	"time"
)

type StackSeverityCounts struct {
	Server    string    `json:"server"`
	Stack     string    `json:"stack"`
	ScannedAt time.Time `json:"scanned_at"`
	Critical  int       `json:"critical"`
	High      int       `json:"high"`
}

func (s *Service) LatestCompletedScanCounts(ctx context.Context) ([]StackSeverityCounts, error) {
	latest := s.db.WithContext(ctx).Model(&ImageScan{}).
		Select("MAX(id)").
		Where("status = ?", ScanStatusCompleted).
		Group("server_id, stack_name")
	var scans []ImageScan
	if err := s.db.WithContext(ctx).Joins("Server").Where("image_scans.id IN (?)", latest).Find(&scans).Error; err != nil {
		return nil, fmt.Errorf("failed to read the latest vulnerability scans: %w", err)
	}
	scanIDs := make([]uint, 0, len(scans))
	for _, scan := range scans {
		scanIDs = append(scanIDs, scan.ID)
	}
	summaries, err := s.vulnerabilitySummariesByScanID(scanIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to count vulnerabilities: %w", err)
	}

	counts := make([]StackSeverityCounts, 0, len(scans))
	for _, scan := range scans {
		if scan.Server.ID == 0 || scan.CompletedAt == nil {
			continue
		}
		summary := summaries[scan.ID]
		counts = append(counts, StackSeverityCounts{
			Server:    scan.Server.Name,
			Stack:     scan.StackName,
			ScannedAt: *scan.CompletedAt,
			Critical:  summary.Critical,
			High:      summary.High,
		})
	}
	sort.SliceStable(counts, func(i, j int) bool {
		if counts[i].Server != counts[j].Server {
			return counts[i].Server < counts[j].Server
		}
		return counts[i].Stack < counts[j].Stack
	})
	return counts, nil
}
