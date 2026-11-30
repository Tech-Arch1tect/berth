package vulnscan

import (
	"berth/internal/domain/authz"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/server"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

type vulnscanServerProvider interface {
	GetServer(id uint) (*server.Server, error)
}

type vulnscanAgentClient interface {
	MakeRequest(ctx context.Context, server *server.Server, method, endpoint string, payload any) (*http.Response, error)
}

type vulnscanAuthorizer interface {
	HasStackPermission(p authz.Principal, serverID uint, stackname, permission string) (bool, error)
}

var (
	ErrScanPermissionDenied       = errors.New("permission denied: stacks.manage required")
	ErrAgentDispatchFailed        = errors.New("failed to dispatch scan to agent")
	ErrScanRequestRejected        = errors.New("agent rejected the scan request")
	ErrCompareRequiresScanResults = errors.New("both scans must have finished with results (completed or partial) before they can be compared")
)

type ScansNotComparableError struct {
	Reason string
}

func (e *ScansNotComparableError) Error() string {
	return "scans are not comparable: " + e.Reason
}

type ScanScopeConflictError struct {
	Existing        *ImageScan
	RequestedFilter string
}

func (e *ScanScopeConflictError) Error() string {
	existingScope := e.Existing.ServiceFilter
	if existingScope == "" {
		existingScope = "all services"
	}
	requestedScope := e.RequestedFilter
	if requestedScope == "" {
		requestedScope = "all services"
	}
	return fmt.Sprintf("a scan covering %s is already running; requested scope %s conflicts", existingScope, requestedScope)
}

type Service struct {
	db         *gorm.DB
	serverSvc  vulnscanServerProvider
	agentSvc   vulnscanAgentClient
	authzSvc   vulnscanAuthorizer
	logger     *zap.Logger
	startLocks sync.Map
}

func (s *Service) lockScanStart(serverID uint, stackName string) func() {
	key := fmt.Sprintf("%d|%s", serverID, stackName)
	muAny, _ := s.startLocks.LoadOrStore(key, &sync.Mutex{})
	mu := muAny.(*sync.Mutex)
	mu.Lock()
	return mu.Unlock
}

func normalizeServiceFilter(services []string) string {
	unique := make(map[string]bool, len(services))
	cleaned := make([]string, 0, len(services))
	for _, svc := range services {
		svc = strings.TrimSpace(svc)
		if svc == "" || unique[svc] {
			continue
		}
		unique[svc] = true
		cleaned = append(cleaned, svc)
	}
	sort.Strings(cleaned)
	return strings.Join(cleaned, ",")
}

func NewService(db *gorm.DB, serverSvc vulnscanServerProvider, agentSvc vulnscanAgentClient, authzSvc vulnscanAuthorizer, logger *zap.Logger) *Service {
	return &Service{
		db:        db,
		serverSvc: serverSvc,
		agentSvc:  agentSvc,
		authzSvc:  authzSvc,
		logger:    logger,
	}
}

type AgentScanResponse struct {
	ID             string              `json:"id"`
	StackName      string              `json:"stack_name"`
	Status         string              `json:"status"`
	TotalImages    int                 `json:"total_images"`
	ScannedImages  int                 `json:"scanned_images"`
	ServiceImages  []AgentServiceImage `json:"service_images,omitempty"`
	StartedAt      time.Time           `json:"started_at"`
	CompletedAt    *time.Time          `json:"completed_at,omitempty"`
	Error          string              `json:"error,omitempty"`
	Results        []AgentImageResult  `json:"results,omitempty"`
	ScannerVersion string              `json:"scanner_version,omitempty"`
	ScannerDBBuilt *time.Time          `json:"scanner_db_built,omitempty"`
}

type AgentServiceImage struct {
	Service string `json:"service"`
	Image   string `json:"image"`
	Digest  string `json:"digest,omitempty"`
}

type AgentImageResult struct {
	ImageName       string               `json:"image_name"`
	Digest          string               `json:"digest,omitempty"`
	Status          string               `json:"status"`
	Error           string               `json:"error,omitempty"`
	Vulnerabilities []AgentVulnerability `json:"vulnerabilities,omitempty"`
	ScannedAt       time.Time            `json:"scanned_at"`
}

type AgentVulnerability struct {
	ID               string          `json:"id"`
	Severity         string          `json:"severity"`
	Package          string          `json:"package"`
	InstalledVersion string          `json:"installed_version"`
	FixedVersion     string          `json:"fixed_version,omitempty"`
	Description      string          `json:"description,omitempty"`
	DataSource       string          `json:"data_source,omitempty"`
	CVSS             float64         `json:"cvss,omitempty"`
	Location         string          `json:"location,omitempty"`
	LayerID          string          `json:"layer_id,omitempty"`
	RawMatch         json.RawMessage `json:"raw_match,omitempty"`
}

type StartScanOptions struct {
	Services []string
}

func (s *Service) StartScan(ctx context.Context, p authz.Principal, serverID uint, stackName string, opts *StartScanOptions) (*ImageScan, error) {
	s.logger.Info("starting vulnerability scan",
		zap.Uint("user_id", p.UserID()),
		zap.Uint("server_id", serverID),
		zap.String("stack_name", stackName),
	)

	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackName, permnames.StacksManage)
	if err != nil {
		s.logger.Error("failed to check permission",
			zap.Error(err),
			zap.Uint("user_id", p.UserID()),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackName),
		)
		return nil, fmt.Errorf("failed to check permission: %w", err)
	}
	if !hasPermission {
		return nil, ErrScanPermissionDenied
	}

	srv, err := s.serverSvc.GetServer(serverID)
	if err != nil {
		s.logger.Error("failed to get server",
			zap.Error(err),
			zap.Uint("server_id", serverID),
		)
		return nil, fmt.Errorf("failed to get server: %w", err)
	}

	var serviceFilter string
	if opts != nil {
		serviceFilter = normalizeServiceFilter(opts.Services)
	}

	unlock := s.lockScanStart(serverID, stackName)

	var existingScan ImageScan
	err = s.db.Where("server_id = ? AND stack_name = ? AND status IN ?",
		serverID, stackName, []string{ScanStatusPending, ScanStatusRunning}).
		First(&existingScan).Error

	if err == nil {
		unlock()
		if existingScan.ServiceFilter == serviceFilter {
			s.logger.Info("returning existing active scan with matching scope",
				zap.Uint("scan_id", existingScan.ID),
				zap.String("status", existingScan.Status),
			)
			return &existingScan, nil
		}
		return nil, &ScanScopeConflictError{Existing: &existingScan, RequestedFilter: serviceFilter}
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		unlock()
		s.logger.Error("failed to check for an active scan",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackName),
		)
		return nil, fmt.Errorf("check for active scan: %w", err)
	}

	scan := &ImageScan{
		ServerID:      serverID,
		StackName:     stackName,
		Status:        ScanStatusPending,
		StartedAt:     time.Now(),
		ServiceFilter: serviceFilter,
	}

	if err := s.db.Create(scan).Error; err != nil {
		unlock()
		s.logger.Error("failed to create scan record",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("stack_name", stackName),
		)
		return nil, fmt.Errorf("failed to create scan record: %w", err)
	}
	unlock()

	endpoint := fmt.Sprintf("/stacks/%s/scan", stackName)

	if serviceFilter != "" {
		endpoint += "?services=" + url.QueryEscape(serviceFilter)
	}
	resp, err := s.agentSvc.MakeRequest(ctx, srv, http.MethodPost, endpoint, nil)
	if err != nil {
		s.markScanFailed(scan, fmt.Sprintf("failed to contact agent: %v", err))
		return nil, fmt.Errorf("%w: %v", ErrAgentDispatchFailed, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(resp.Body)
		var agentError struct {
			Error string `json:"error"`
		}
		reason := json.Unmarshal(body, &agentError) == nil && agentError.Error != ""
		if resp.StatusCode == http.StatusBadRequest && reason {
			s.markScanFailed(scan, agentError.Error)
			return nil, fmt.Errorf("%w: %s", ErrScanRequestRejected, agentError.Error)
		}
		s.markScanFailed(scan, fmt.Sprintf("agent returned status %d: %s", resp.StatusCode, string(body)))
		if reason {
			return nil, fmt.Errorf("%w: agent returned status %d: %s", ErrAgentDispatchFailed, resp.StatusCode, agentError.Error)
		}
		return nil, fmt.Errorf("%w: agent returned status %d", ErrAgentDispatchFailed, resp.StatusCode)
	}

	var agentResp AgentScanResponse
	if err := json.NewDecoder(resp.Body).Decode(&agentResp); err != nil {
		s.markScanFailed(scan, fmt.Sprintf("failed to parse agent response: %v", err))
		return nil, fmt.Errorf("%w: unparseable agent response", ErrAgentDispatchFailed)
	}

	scan.AgentScanID = agentResp.ID
	scan.Status = ScanStatusRunning
	scan.TotalImages = agentResp.TotalImages

	if err := s.db.Save(scan).Error; err != nil {
		s.logger.Error("failed to update scan with agent ID",
			zap.Error(err),
			zap.Uint("scan_id", scan.ID),
			zap.String("agent_scan_id", agentResp.ID),
		)
	}

	s.logger.Info("vulnerability scan started successfully",
		zap.Uint("scan_id", scan.ID),
		zap.String("agent_scan_id", agentResp.ID),
		zap.Int("total_images", agentResp.TotalImages),
	)

	return scan, nil
}

func (s *Service) markScanFailed(scan *ImageScan, errorMsg string) {
	s.logger.Error("marking scan as failed",
		zap.Uint("scan_id", scan.ID),
		zap.String("error", errorMsg),
	)

	now := time.Now()
	scan.Status = ScanStatusFailed
	scan.ErrorMessage = errorMsg
	scan.CompletedAt = &now

	if err := s.db.Save(scan).Error; err != nil {
		s.logger.Error("failed to update scan status to failed",
			zap.Error(err),
			zap.Uint("scan_id", scan.ID),
		)
	}
}

func (s *Service) GetScan(ctx context.Context, p authz.Principal, scanID uint) (*ImageScan, error) {
	var scan ImageScan
	if err := s.db.Preload("Vulnerabilities").Preload("Scopes").Preload("ServiceImages").Preload("FailedImages").First(&scan, scanID).Error; err != nil {
		return nil, err
	}

	hasPermission, err := s.authzSvc.HasStackPermission(p, scan.ServerID, scan.StackName, permnames.StacksRead)
	if err != nil {
		return nil, fmt.Errorf("failed to check permission: %w", err)
	}
	if !hasPermission {
		return nil, fmt.Errorf("permission denied: stacks.read required")
	}

	return &scan, nil
}

type ScanWithSummary struct {
	Scan    ImageScan             `json:"scan"`
	Summary *VulnerabilitySummary `json:"summary,omitempty"`
}

func (s *Service) GetScansForStack(ctx context.Context, p authz.Principal, serverID uint, stackName string, page, pageSize int) ([]ImageScan, int64, error) {
	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackName, permnames.StacksRead)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to check permission: %w", err)
	}
	if !hasPermission {
		return nil, 0, fmt.Errorf("permission denied: stacks.read required")
	}

	scoped := s.db.Model(&ImageScan{}).Where("server_id = ? AND stack_name = ?", serverID, stackName)

	var total int64
	if err := scoped.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var scans []ImageScan
	if err := s.db.Preload("ServiceImages").Preload("FailedImages").
		Where("server_id = ? AND stack_name = ?", serverID, stackName).
		Order("created_at DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&scans).Error; err != nil {
		return nil, 0, err
	}
	return scans, total, nil
}

func (s *Service) GetScansForStackWithSummaries(ctx context.Context, p authz.Principal, serverID uint, stackName string, page, pageSize int) ([]ScanWithSummary, int64, error) {
	scans, total, err := s.GetScansForStack(ctx, p, serverID, stackName, page, pageSize)
	if err != nil {
		return nil, 0, err
	}

	scanIDs := make([]uint, 0, len(scans))
	for _, scan := range scans {
		if scan.HasResults() {
			scanIDs = append(scanIDs, scan.ID)
		}
	}
	summaries, err := s.vulnerabilitySummariesByScanID(scanIDs)
	if err != nil {
		return nil, 0, err
	}

	result := make([]ScanWithSummary, len(scans))
	for i, scan := range scans {
		result[i].Scan = scan
		result[i].Summary = summaries[scan.ID]
	}

	return result, total, nil
}

func (s *Service) vulnerabilitySummariesByScanID(scanIDs []uint) (map[uint]*VulnerabilitySummary, error) {
	summaries := make(map[uint]*VulnerabilitySummary, len(scanIDs))
	if len(scanIDs) == 0 {
		return summaries, nil
	}

	var results []struct {
		ScanID   uint
		Severity string
		Count    int
	}
	if err := s.db.Model(&ImageVulnerability{}).
		Select("scan_id, severity, COUNT(*) as count").
		Where("scan_id IN ?", scanIDs).
		Group("scan_id, severity").
		Scan(&results).Error; err != nil {
		return nil, err
	}

	for _, id := range scanIDs {
		summaries[id] = &VulnerabilitySummary{}
	}
	for _, r := range results {
		summary := summaries[r.ScanID]
		if summary == nil {
			summary = &VulnerabilitySummary{}
			summaries[r.ScanID] = summary
		}
		switch r.Severity {
		case VulnSeverityCritical:
			summary.Critical = r.Count
		case VulnSeverityHigh:
			summary.High = r.Count
		case VulnSeverityMedium:
			summary.Medium = r.Count
		case VulnSeverityLow:
			summary.Low = r.Count
		case VulnSeverityNegligible:
			summary.Negligible = r.Count
		default:
			summary.Unknown += r.Count
		}
		summary.Total += r.Count
	}

	return summaries, nil
}

func (s *Service) PollScan(ctx context.Context, scan *ImageScan) error {
	if scan.IsTerminal() {
		return nil
	}

	if scan.AgentScanID == "" {
		if time.Since(scan.StartedAt) > 2*time.Minute {
			scan.Status = ScanStatusFailed
			scan.ErrorMessage = "scan was never dispatched to the agent"
			now := time.Now()
			scan.CompletedAt = &now
			if err := s.db.Save(scan).Error; err != nil {
				return err
			}
		}
		return nil
	}

	srv, err := s.serverSvc.GetServer(scan.ServerID)
	if err != nil {
		s.recordPollFailure(scan, fmt.Sprintf("failed to get server: %v", err))
		return err
	}

	endpoint := fmt.Sprintf("/scans/%s", scan.AgentScanID)
	resp, err := s.agentSvc.MakeRequest(ctx, srv, http.MethodGet, endpoint, nil)
	if err != nil {
		s.recordPollFailure(scan, fmt.Sprintf("failed to contact agent: %v", err))
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(resp.Body)
		errMsg := fmt.Sprintf("agent returned status %d: %s", resp.StatusCode, string(body))
		s.recordPollFailure(scan, errMsg)
		return fmt.Errorf("poll failed: %s", errMsg)
	}

	var agentResp AgentScanResponse
	if err := json.NewDecoder(resp.Body).Decode(&agentResp); err != nil {
		s.recordPollFailure(scan, fmt.Sprintf("failed to parse agent response: %v", err))
		return err
	}

	now := time.Now()
	scan.LastPolledAt = &now
	scan.PollFailures = 0
	scan.LastPollError = ""
	scan.ScannedImages = agentResp.ScannedImages

	if agentResp.Status == "completed" || agentResp.Status == "failed" {
		scan.Status = agentResp.Status
		scan.CompletedAt = agentResp.CompletedAt
		scan.ErrorMessage = agentResp.Error
		scan.ScannerVersion = agentResp.ScannerVersion
		scan.ScannerDBBuilt = agentResp.ScannerDBBuilt

		if agentResp.Status == "completed" {
			scan.FullCoverage = isFullCoverage(scan.ServiceFilter, &agentResp)
			err := s.db.Transaction(func(tx *gorm.DB) error {
				if err := s.storeScanResults(tx, scan, &agentResp); err != nil {
					return err
				}
				return tx.Save(scan).Error
			})
			if err != nil {
				s.logger.Error("failed to store scan results",
					zap.Error(err),
					zap.Uint("scan_id", scan.ID),
				)
				return err
			}
		}
	}

	if err := s.db.Save(scan).Error; err != nil {
		s.logger.Error("failed to save scan after poll",
			zap.Error(err),
			zap.Uint("scan_id", scan.ID),
		)
		return err
	}

	return nil
}

func (s *Service) recordPollFailure(scan *ImageScan, errMsg string) {
	now := time.Now()
	scan.LastPolledAt = &now
	scan.PollFailures++
	scan.LastPollError = errMsg

	if err := s.db.Save(scan).Error; err != nil {
		s.logger.Error("failed to record poll failure",
			zap.Error(err),
			zap.Uint("scan_id", scan.ID),
		)
	}
}

func isFullCoverage(serviceFilter string, agentResp *AgentScanResponse) bool {
	if serviceFilter != "" {
		return false
	}
	if len(agentResp.Results) == 0 || agentResp.ScannedImages != agentResp.TotalImages {
		return false
	}
	for _, result := range agentResp.Results {
		if result.Status != "completed" {
			return false
		}
	}
	return true
}

func (s *Service) storeScanResults(tx *gorm.DB, scan *ImageScan, agentResp *AgentScanResponse) error {
	if err := tx.Unscoped().Where("scan_id = ?", scan.ID).Delete(&ScanServiceImage{}).Error; err != nil {
		return fmt.Errorf("failed to clear previous scan service images: %w", err)
	}
	if err := tx.Unscoped().Where("scan_id = ?", scan.ID).Delete(&ScanScope{}).Error; err != nil {
		return fmt.Errorf("failed to clear previous scan scopes: %w", err)
	}
	if err := tx.Unscoped().Where("scan_id = ?", scan.ID).Delete(&ScanImageFailure{}).Error; err != nil {
		return fmt.Errorf("failed to clear previous scan image failures: %w", err)
	}
	if err := tx.Unscoped().Where("scan_id = ?", scan.ID).Delete(&ImageVulnerability{}).Error; err != nil {
		return fmt.Errorf("failed to clear previous scan vulnerabilities: %w", err)
	}

	results := agentResp.Results

	serviceImages := make([]ScanServiceImage, 0, len(agentResp.ServiceImages))
	for _, si := range agentResp.ServiceImages {
		serviceImages = append(serviceImages, ScanServiceImage{
			ScanID:      scan.ID,
			ServiceName: si.Service,
			ImageName:   si.Image,
			ImageDigest: si.Digest,
		})
	}
	if len(serviceImages) > 0 {
		if err := tx.CreateInBatches(serviceImages, 100).Error; err != nil {
			return fmt.Errorf("failed to store scan service images: %w", err)
		}
	}

	var vulns []ImageVulnerability
	var scopes []ScanScope
	var failures []ScanImageFailure
	seenImages := make(map[string]bool)

	for _, result := range results {
		if result.Status != ScanStatusCompleted {
			failures = append(failures, ScanImageFailure{ScanID: scan.ID, ImageName: result.ImageName, Status: result.Status, Error: result.Error})
			continue
		}

		if !seenImages[result.ImageName] {
			seenImages[result.ImageName] = true
			scopes = append(scopes, ScanScope{
				ScanID:      scan.ID,
				ImageName:   result.ImageName,
				ImageDigest: result.Digest,
			})
		}

		for _, v := range result.Vulnerabilities {
			vuln := ImageVulnerability{
				ScanID:           scan.ID,
				ImageName:        result.ImageName,
				VulnerabilityID:  v.ID,
				Severity:         v.Severity,
				Package:          v.Package,
				InstalledVersion: v.InstalledVersion,
				FixedVersion:     v.FixedVersion,
				Description:      v.Description,
				DataSource:       v.DataSource,
				CVSS:             v.CVSS,
				Location:         v.Location,
				LayerID:          v.LayerID,
			}
			if len(v.RawMatch) > 0 {
				vuln.RawMatch = string(v.RawMatch)
			}
			vulns = append(vulns, vuln)
		}
	}

	if len(scopes) > 0 {
		if err := tx.CreateInBatches(scopes, 100).Error; err != nil {
			return fmt.Errorf("failed to store scan scopes: %w", err)
		}
		s.logger.Debug("stored scan scopes",
			zap.Uint("scan_id", scan.ID),
			zap.Int("count", len(scopes)),
		)
	}

	if len(vulns) > 0 {
		if err := tx.CreateInBatches(vulns, 100).Error; err != nil {
			return fmt.Errorf("failed to store vulnerabilities: %w", err)
		}

		s.logger.Info("stored vulnerabilities",
			zap.Uint("scan_id", scan.ID),
			zap.Int("count", len(vulns)),
		)
	}

	if len(failures) > 0 {
		if err := tx.CreateInBatches(failures, 100).Error; err != nil {
			return fmt.Errorf("failed to store scan image failures: %w", err)
		}
	}

	scan.ScannedImages = len(scopes)
	switch {
	case len(failures) == 0:
		scan.Status = ScanStatusCompleted
	case len(scopes) == 0:
		scan.Status = ScanStatusFailed
		reasons := make([]string, 0, len(failures))
		for _, failure := range failures {
			reasons = append(reasons, fmt.Sprintf("%s: %s", failure.ImageName, failure.Error))
		}
		scan.ErrorMessage = "No image could be scanned. " + strings.Join(reasons, "; ")
	default:
		scan.Status = ScanStatusPartial
	}

	return nil
}

func (s *Service) CleanupStaleScans() error {
	now := time.Now()
	staleThreshold := now.Add(-1 * time.Hour)
	maxPollFailures := 10

	var staleScans []ImageScan
	if err := s.db.Where("status IN ? AND started_at < ?",
		[]string{ScanStatusPending, ScanStatusRunning},
		staleThreshold).
		Find(&staleScans).Error; err != nil {
		return fmt.Errorf("failed to query stale scans: %w", err)
	}

	for i := range staleScans {
		scan := &staleScans[i]
		scan.Status = ScanStatusTimeout
		scan.ErrorMessage = "scan timed out after 1 hour"
		scan.CompletedAt = &now

		if err := s.db.Save(scan).Error; err != nil {
			s.logger.Error("failed to mark scan as timed out",
				zap.Error(err),
				zap.Uint("scan_id", scan.ID),
			)
			continue
		}

		s.logger.Info("marked stale scan as timed out",
			zap.Uint("scan_id", scan.ID),
			zap.String("stack_name", scan.StackName),
		)
	}

	var failedPollingScans []ImageScan
	if err := s.db.Where("status IN ? AND poll_failures >= ?",
		[]string{ScanStatusPending, ScanStatusRunning},
		maxPollFailures).
		Find(&failedPollingScans).Error; err != nil {
		return fmt.Errorf("failed to query failed polling scans: %w", err)
	}

	for i := range failedPollingScans {
		scan := &failedPollingScans[i]
		scan.Status = ScanStatusFailed
		scan.ErrorMessage = fmt.Sprintf("exceeded maximum poll failures (%d)", maxPollFailures)
		scan.CompletedAt = &now

		if err := s.db.Save(scan).Error; err != nil {
			s.logger.Error("failed to mark scan as failed due to poll failures",
				zap.Error(err),
				zap.Uint("scan_id", scan.ID),
			)
			continue
		}

		s.logger.Info("marked scan as failed due to poll failures",
			zap.Uint("scan_id", scan.ID),
			zap.String("stack_name", scan.StackName),
			zap.Int("poll_failures", scan.PollFailures),
		)
	}

	return nil
}

func (s *Service) GetLatestScanForStack(ctx context.Context, p authz.Principal, serverID uint, stackName string) (*ImageScan, error) {
	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackName, permnames.StacksRead)
	if err != nil {
		return nil, fmt.Errorf("failed to check permission: %w", err)
	}
	if !hasPermission {
		return nil, fmt.Errorf("permission denied: stacks.read required")
	}

	var scan ImageScan
	if err := s.db.Preload("Vulnerabilities").Preload("Scopes").Preload("ServiceImages").Preload("FailedImages").
		Where("server_id = ? AND stack_name = ?", serverID, stackName).
		Order("created_at DESC").
		First(&scan).Error; err != nil {
		return nil, err
	}
	return &scan, nil
}

type VulnerabilitySummary struct {
	Critical   int `json:"critical"`
	High       int `json:"high"`
	Medium     int `json:"medium"`
	Low        int `json:"low"`
	Negligible int `json:"negligible"`
	Unknown    int `json:"unknown"`
	Total      int `json:"total"`
}

type ScanComparison struct {
	BaseScan          *ImageScan           `json:"base_scan"`
	CompareScan       *ImageScan           `json:"compare_scan"`
	NewVulns          []ImageVulnerability `json:"new_vulnerabilities"`
	FixedVulns        []ImageVulnerability `json:"fixed_vulnerabilities"`
	UnchangedCount    int                  `json:"unchanged_count"`
	SameScope         bool                 `json:"same_scope"`
	BaseOnlyImages    []string             `json:"base_only_images"`
	CompareOnlyImages []string             `json:"compare_only_images"`
	CommonImages      []string             `json:"common_images"`
	ServiceNames      []string             `json:"service_names"`
	ScannerDBDiffers  bool                 `json:"scanner_db_differs"`
}

func scanServiceNameSet(serviceImages []ScanServiceImage) map[string]bool {
	names := make(map[string]bool, len(serviceImages))
	for _, si := range serviceImages {
		names[si.ServiceName] = true
	}
	return names
}

func sortedKeys(set map[string]bool) []string {
	keys := make([]string, 0, len(set))
	for k := range set {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

func equalStringSets(a, b map[string]bool) bool {
	if len(a) != len(b) {
		return false
	}
	for k := range a {
		if !b[k] {
			return false
		}
	}
	return true
}

func scannerDBDiffers(base, compare *ImageScan) bool {
	if base.ScannerVersion != compare.ScannerVersion {
		return true
	}
	if (base.ScannerDBBuilt == nil) != (compare.ScannerDBBuilt == nil) {
		return true
	}
	if base.ScannerDBBuilt != nil && !base.ScannerDBBuilt.Equal(*compare.ScannerDBBuilt) {
		return true
	}
	return false
}

func (s *Service) CompareScans(ctx context.Context, p authz.Principal, baseScanID, compareScanID uint) (*ScanComparison, error) {
	baseScan, err := s.GetScan(ctx, p, baseScanID)
	if err != nil {
		return nil, fmt.Errorf("failed to get base scan: %w", err)
	}

	compareScan, err := s.GetScan(ctx, p, compareScanID)
	if err != nil {
		return nil, fmt.Errorf("failed to get compare scan: %w", err)
	}

	if baseScan.ServerID != compareScan.ServerID || baseScan.StackName != compareScan.StackName {
		return nil, &ScansNotComparableError{Reason: "scans are from different stacks"}
	}

	if !baseScan.HasResults() || !compareScan.HasResults() {
		return nil, ErrCompareRequiresScanResults
	}

	if len(baseScan.ServiceImages) == 0 || len(compareScan.ServiceImages) == 0 {
		return nil, &ScansNotComparableError{Reason: "at least one scan predates scope recording and cannot be compared"}
	}

	baseServices := scanServiceNameSet(baseScan.ServiceImages)
	compareServices := scanServiceNameSet(compareScan.ServiceImages)
	if !equalStringSets(baseServices, compareServices) {
		return nil, &ScansNotComparableError{
			Reason: fmt.Sprintf("scans cover different services (%s vs %s)",
				strings.Join(sortedKeys(baseServices), ", "),
				strings.Join(sortedKeys(compareServices), ", ")),
		}
	}

	var baseScopes, compareScopes []ScanScope
	if err := s.db.Where("scan_id = ?", baseScanID).Find(&baseScopes).Error; err != nil {
		return nil, fmt.Errorf("load base scan scopes: %w", err)
	}
	if err := s.db.Where("scan_id = ?", compareScanID).Find(&compareScopes).Error; err != nil {
		return nil, fmt.Errorf("load compare scan scopes: %w", err)
	}

	baseImageSet := make(map[string]bool)
	for _, scope := range baseScopes {
		baseImageSet[scope.ImageName] = true
	}
	compareImageSet := make(map[string]bool)
	for _, scope := range compareScopes {
		compareImageSet[scope.ImageName] = true
	}

	var commonImages, baseOnlyImages, compareOnlyImages []string
	for img := range baseImageSet {
		if compareImageSet[img] {
			commonImages = append(commonImages, img)
		} else {
			baseOnlyImages = append(baseOnlyImages, img)
		}
	}
	for img := range compareImageSet {
		if !baseImageSet[img] {
			compareOnlyImages = append(compareOnlyImages, img)
		}
	}

	sameScope := len(baseOnlyImages) == 0 && len(compareOnlyImages) == 0

	commonImageSet := make(map[string]bool)
	for _, img := range commonImages {
		commonImageSet[img] = true
	}

	baseVulnMap := make(map[string]ImageVulnerability)
	for _, v := range baseScan.Vulnerabilities {

		if len(baseScopes) > 0 && !commonImageSet[v.ImageName] {
			continue
		}
		key := fmt.Sprintf("%s|%s|%s|%s", v.VulnerabilityID, v.ImageName, v.Package, v.InstalledVersion)
		baseVulnMap[key] = v
	}

	compareVulnMap := make(map[string]ImageVulnerability)
	for _, v := range compareScan.Vulnerabilities {

		if len(compareScopes) > 0 && !commonImageSet[v.ImageName] {
			continue
		}
		key := fmt.Sprintf("%s|%s|%s|%s", v.VulnerabilityID, v.ImageName, v.Package, v.InstalledVersion)
		compareVulnMap[key] = v
	}

	var newVulns []ImageVulnerability
	var fixedVulns []ImageVulnerability
	unchangedCount := 0

	for key, v := range compareVulnMap {
		if _, exists := baseVulnMap[key]; !exists {
			newVulns = append(newVulns, v)
		} else {
			unchangedCount++
		}
	}

	for key, v := range baseVulnMap {
		if _, exists := compareVulnMap[key]; !exists {
			fixedVulns = append(fixedVulns, v)
		}
	}

	sortVulnerabilities(newVulns)
	sortVulnerabilities(fixedVulns)
	sort.Strings(commonImages)
	sort.Strings(baseOnlyImages)
	sort.Strings(compareOnlyImages)

	return &ScanComparison{
		BaseScan:          baseScan,
		CompareScan:       compareScan,
		NewVulns:          newVulns,
		FixedVulns:        fixedVulns,
		UnchangedCount:    unchangedCount,
		SameScope:         sameScope,
		BaseOnlyImages:    baseOnlyImages,
		CompareOnlyImages: compareOnlyImages,
		CommonImages:      commonImages,
		ServiceNames:      sortedKeys(baseServices),
		ScannerDBDiffers:  scannerDBDiffers(baseScan, compareScan),
	}, nil
}

func severityOrder(severity string) int {
	switch severity {
	case VulnSeverityCritical:
		return 0
	case VulnSeverityHigh:
		return 1
	case VulnSeverityMedium:
		return 2
	case VulnSeverityLow:
		return 3
	case VulnSeverityNegligible:
		return 4
	default:
		return 5
	}
}

func sortVulnerabilities(vulns []ImageVulnerability) {
	sort.SliceStable(vulns, func(i, j int) bool {
		oi, oj := severityOrder(vulns[i].Severity), severityOrder(vulns[j].Severity)
		if oi != oj {
			return oi < oj
		}
		if vulns[i].VulnerabilityID != vulns[j].VulnerabilityID {
			return vulns[i].VulnerabilityID < vulns[j].VulnerabilityID
		}
		return vulns[i].Package < vulns[j].Package
	})
}

type ScanTrendPoint struct {
	ScanID  uint                  `json:"scan_id"`
	Date    time.Time             `json:"date"`
	Summary *VulnerabilitySummary `json:"summary"`
}

type ImageTrendPoint struct {
	ScanID  uint                  `json:"scan_id"`
	Date    time.Time             `json:"date"`
	Summary *VulnerabilitySummary `json:"summary"`
}

type PerImageTrend struct {
	ImageName   string            `json:"image_name"`
	TrendPoints []ImageTrendPoint `json:"trend_points"`
}

type ScanTrendResponse struct {
	StackTrend    []ScanTrendPoint `json:"stack_trend"`
	PerImageTrend []PerImageTrend  `json:"per_image_trend"`
	ScopeWarning  string           `json:"scope_warning,omitempty"`
}

func (s *Service) GetScanTrend(ctx context.Context, p authz.Principal, serverID uint, stackName string, limit int) (*ScanTrendResponse, error) {
	hasPermission, err := s.authzSvc.HasStackPermission(p, serverID, stackName, permnames.StacksRead)
	if err != nil {
		return nil, fmt.Errorf("failed to check permission: %w", err)
	}
	if !hasPermission {
		return nil, fmt.Errorf("permission denied: stacks.read required")
	}

	if limit <= 0 {
		limit = 10
	}
	if limit > 50 {
		limit = 50
	}

	var scans []ImageScan
	if err := s.db.Preload("Scopes").
		Where("server_id = ? AND stack_name = ? AND status = ?", serverID, stackName, ScanStatusCompleted).
		Order("started_at DESC").
		Limit(limit).
		Find(&scans).Error; err != nil {
		return nil, err
	}

	stackTrend := make([]ScanTrendPoint, 0, len(scans))
	for i := len(scans) - 1; i >= 0; i-- {
		scan := scans[i]

		if !scan.FullCoverage {
			continue
		}
		summary, err := s.GetVulnerabilitySummary(scan.ID)
		if err != nil {
			continue
		}
		stackTrend = append(stackTrend, ScanTrendPoint{
			ScanID:  scan.ID,
			Date:    scan.StartedAt,
			Summary: summary,
		})
	}

	imageScans := make(map[string][]struct {
		scanID    uint
		startedAt time.Time
	})

	var firstScopeSet map[string]bool
	allSameScope := true

	for i, scan := range scans {
		scopeSet := make(map[string]bool)
		for _, scope := range scan.Scopes {
			scopeSet[scope.ImageName] = true
			imageScans[scope.ImageName] = append(imageScans[scope.ImageName], struct {
				scanID    uint
				startedAt time.Time
			}{scan.ID, scan.StartedAt})
		}

		if i == 0 {
			firstScopeSet = scopeSet
		} else if allSameScope && len(scan.Scopes) > 0 {
			if len(scopeSet) != len(firstScopeSet) {
				allSameScope = false
			} else {
				for img := range scopeSet {
					if !firstScopeSet[img] {
						allSameScope = false
						break
					}
				}
			}
		}
	}

	perImageTrend := make([]PerImageTrend, 0)
	for imageName, scanInfos := range imageScans {
		trendPoints := make([]ImageTrendPoint, 0, len(scanInfos))

		for i := len(scanInfos) - 1; i >= 0; i-- {
			info := scanInfos[i]
			summary, err := s.GetVulnerabilitySummaryForImage(info.scanID, imageName)
			if err != nil {
				continue
			}
			trendPoints = append(trendPoints, ImageTrendPoint{
				ScanID:  info.scanID,
				Date:    info.startedAt,
				Summary: summary,
			})
		}

		if len(trendPoints) >= 2 {
			perImageTrend = append(perImageTrend, PerImageTrend{
				ImageName:   imageName,
				TrendPoints: trendPoints,
			})
		}
	}

	var scopeWarning string
	if !allSameScope && len(scans) >= 2 {
		scopeWarning = "Some scans covered different sets of images. The stack trend includes only full-coverage scans; per-image trends show only scans that included each image."
	}

	return &ScanTrendResponse{
		StackTrend:    stackTrend,
		PerImageTrend: perImageTrend,
		ScopeWarning:  scopeWarning,
	}, nil
}

func (s *Service) GetVulnerabilitySummary(scanID uint) (*VulnerabilitySummary, error) {
	var results []struct {
		Severity string
		Count    int
	}

	if err := s.db.Model(&ImageVulnerability{}).
		Select("severity, COUNT(*) as count").
		Where("scan_id = ?", scanID).
		Group("severity").
		Scan(&results).Error; err != nil {
		return nil, err
	}

	summary := &VulnerabilitySummary{}
	for _, r := range results {
		switch r.Severity {
		case VulnSeverityCritical:
			summary.Critical = r.Count
		case VulnSeverityHigh:
			summary.High = r.Count
		case VulnSeverityMedium:
			summary.Medium = r.Count
		case VulnSeverityLow:
			summary.Low = r.Count
		case VulnSeverityNegligible:
			summary.Negligible = r.Count
		default:
			summary.Unknown += r.Count
		}
		summary.Total += r.Count
	}

	return summary, nil
}

func (s *Service) ScanStackRef(scanID uint) (serverID uint, stackName string, err error) {
	var scan ImageScan
	if err := s.db.Select("server_id, stack_name").First(&scan, scanID).Error; err != nil {
		return 0, "", err
	}
	return scan.ServerID, scan.StackName, nil
}

func (s *Service) GetVulnerabilitySummaryForImage(scanID uint, imageName string) (*VulnerabilitySummary, error) {
	var results []struct {
		Severity string
		Count    int
	}

	if err := s.db.Model(&ImageVulnerability{}).
		Select("severity, COUNT(*) as count").
		Where("scan_id = ? AND image_name = ?", scanID, imageName).
		Group("severity").
		Scan(&results).Error; err != nil {
		return nil, err
	}

	summary := &VulnerabilitySummary{}
	for _, r := range results {
		switch r.Severity {
		case VulnSeverityCritical:
			summary.Critical = r.Count
		case VulnSeverityHigh:
			summary.High = r.Count
		case VulnSeverityMedium:
			summary.Medium = r.Count
		case VulnSeverityLow:
			summary.Low = r.Count
		case VulnSeverityNegligible:
			summary.Negligible = r.Count
		default:
			summary.Unknown += r.Count
		}
		summary.Total += r.Count
	}

	return summary, nil
}
