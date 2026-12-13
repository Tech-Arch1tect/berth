package schedules

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sort"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/notifications"
	"berth/internal/domain/operationlogs"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/server"
	"berth/internal/domain/user"

	"gorm.io/gorm"
)

const recentRunCount = 20

type stackAuthorizer interface {
	HasStackPermission(p authz.Principal, serverID uint, stackname, permission string) (bool, error)
}

type manualRunner interface {
	RunNow(job Job, userID uint) (*Run, error)
}

type operationLogReader interface {
	GetOperationLogDetails(logID uint, userID *uint, key *authz.KeyDescriptor) (*operationlogs.OperationLogDetailData, error)
}

type destinationReader interface {
	Exist(ctx context.Context, ids []uint) (bool, error)
	Names(ctx context.Context, ids []uint) (map[uint]notifications.DestinationOption, error)
}

type Service struct {
	db           *gorm.DB
	authorizer   stackAuthorizer
	runner       manualRunner
	logs         operationLogReader
	destinations destinationReader
}

func NewService(db *gorm.DB, authorizer stackAuthorizer, runner manualRunner, logs operationLogReader, destinations destinationReader) *Service {
	return &Service{db: db, authorizer: authorizer, runner: runner, logs: logs, destinations: destinations}
}

func DetachDestination(tx *gorm.DB, destinationID uint) error {
	return tx.Where("destination_id = ?", destinationID).Delete(&JobDestination{}).Error
}

func NextRuns(cronExpression, timezone string, now time.Time) ([]time.Time, error) {
	sched, err := newSchedule(cronExpression, timezone, "", now)
	if err != nil {
		return nil, err
	}
	first, err := sched.nextAfter(now)
	if err != nil {
		return nil, err
	}
	return sched.runsFrom(first, 5), nil
}

func (s *Service) List(ctx context.Context, p authz.Principal) ([]JobInfo, error) {
	var jobs []Job
	if err := s.jobsQuery(ctx).Order("name, id").Find(&jobs).Error; err != nil {
		return nil, fmt.Errorf("failed to list scheduled jobs: %w", err)
	}
	visible := make([]Job, 0, len(jobs))
	for _, job := range jobs {
		ok, err := s.canSee(p, job)
		if err != nil {
			return nil, err
		}
		if ok {
			visible = append(visible, job)
		}
	}
	return s.describe(ctx, p, visible)
}

func (s *Service) Get(ctx context.Context, p authz.Principal, id uint) (*JobInfo, error) {
	job, err := s.visibleJob(ctx, p, id)
	if err != nil {
		return nil, err
	}
	return s.describeOne(ctx, p, job)
}

func (s *Service) ListRuns(ctx context.Context, p authz.Principal, jobID uint, req RunListRequest) ([]JobRunSummary, int64, error) {
	if _, err := s.visibleJob(ctx, p, jobID); err != nil {
		return nil, 0, err
	}
	var total int64
	if err := s.db.WithContext(ctx).Model(&Run{}).Where("job_id = ?", jobID).Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("failed to count scheduled job runs: %w", err)
	}
	var runs []Run
	if err := s.db.WithContext(ctx).Where("job_id = ?", jobID).Order("id DESC").
		Limit(req.PerPage).Offset((req.Page - 1) * req.PerPage).Find(&runs).Error; err != nil {
		return nil, 0, fmt.Errorf("failed to read scheduled job runs: %w", err)
	}
	usernames, err := s.usernames(ctx, triggeredBy(runs...))
	if err != nil {
		return nil, 0, err
	}
	summaries := make([]JobRunSummary, 0, len(runs))
	for _, run := range runs {
		summaries = append(summaries, summarise(run, usernames))
	}
	return summaries, total, nil
}

func (s *Service) GetStepOutput(ctx context.Context, p authz.Principal, jobID, runID, stepID uint) (*operationlogs.OperationLogDetailData, error) {
	if _, err := s.visibleJob(ctx, p, jobID); err != nil {
		return nil, err
	}
	var steps []struct {
		Type           string
		OperationLogID *uint
		ServerID       uint
		StackName      string
	}
	err := s.db.WithContext(ctx).Table("scheduled_job_run_steps AS s").
		Select("s.type, s.operation_log_id, t.server_id, t.stack_name").
		Joins("JOIN scheduled_job_run_targets AS t ON t.id = s.run_target_id").
		Joins("JOIN scheduled_job_runs AS r ON r.id = t.run_id").
		Where("s.id = ? AND r.id = ? AND r.job_id = ?", stepID, runID, jobID).
		Limit(1).Scan(&steps).Error
	if err != nil {
		return nil, fmt.Errorf("failed to read scheduled job run step: %w", err)
	}
	if len(steps) == 0 {
		return nil, ErrStepNotFound
	}
	step := steps[0]
	if step.Type == StepCommand {
		allowed, err := s.holds(p, step.ServerID, step.StackName, permnames.StacksRead)
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, ErrStepOutputHidden
		}
	}
	if step.OperationLogID == nil {
		return nil, ErrStepHasNoOutput
	}
	detail, err := s.logs.GetOperationLogDetails(*step.OperationLogID, nil, nil)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrStepOutputRemoved
	}
	if err != nil {
		return nil, fmt.Errorf("failed to read scheduled job step output: %w", err)
	}
	return detail, nil
}

func (s *Service) GetRun(ctx context.Context, p authz.Principal, jobID, runID uint) (*JobRunDetail, error) {
	if _, err := s.visibleJob(ctx, p, jobID); err != nil {
		return nil, err
	}
	var run Run
	err := s.db.WithContext(ctx).
		Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Preload("Targets.Steps", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Where("id = ? AND job_id = ?", runID, jobID).First(&run).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, ErrRunNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to read scheduled job run: %w", err)
	}
	serverIDs := make([]uint, 0, len(run.Targets))
	for _, target := range run.Targets {
		serverIDs = append(serverIDs, target.ServerID)
	}
	names, err := s.serverNames(ctx, serverIDs)
	if err != nil {
		return nil, err
	}
	usernames, err := s.usernames(ctx, triggeredBy(run))
	if err != nil {
		return nil, err
	}
	var sent []RunNotification
	if err := s.db.WithContext(ctx).Where("run_id = ?", run.ID).Order("id").Find(&sent).Error; err != nil {
		return nil, fmt.Errorf("failed to read scheduled job run notifications: %w", err)
	}
	detail := &JobRunDetail{
		JobRunSummary: summarise(run, usernames),
		Targets:       make([]JobRunTargetInfo, 0, len(run.Targets)),
		Notifications: make([]RunNotificationInfo, 0, len(sent)),
	}
	for _, notification := range sent {
		detail.Notifications = append(detail.Notifications, RunNotificationInfo{
			DestinationName: notification.DestinationName,
			State:           notification.State,
			Reason:          notification.Reason,
			SentAt:          notification.SentAt,
		})
	}
	for _, target := range run.Targets {
		info := JobRunTargetInfo{
			ServerID:   target.ServerID,
			ServerName: names[target.ServerID],
			StackName:  target.StackName,
			Position:   target.Position,
			State:      target.State,
			Reason:     target.Reason,
			Steps:      make([]JobRunStepInfo, 0, len(target.Steps)),
		}
		for _, step := range target.Steps {
			info.Steps = append(info.Steps, JobRunStepInfo{
				ID:              step.ID,
				Type:            step.Type,
				Operation:       step.Operation,
				Services:        nonNil(step.Services),
				Arguments:       nonNil(step.Arguments),
				RunAfterFailure: step.RunAfterFailure,
				State:           step.State,
				Reason:          step.Reason,
				ExitCode:        step.ExitCode,
				OperationLogID:  step.OperationLogID,
				StartedAt:       step.StartedAt,
				FinishedAt:      step.FinishedAt,
			})
		}
		detail.Targets = append(detail.Targets, info)
	}
	return detail, nil
}

func (s *Service) Create(ctx context.Context, p authz.Principal, req JobRequest) (*JobInfo, error) {
	job := Job{OwnerUserID: p.UserID()}
	if err := s.apply(ctx, p, &job, req); err != nil {
		return nil, err
	}
	return s.describeOne(ctx, p, job)
}

func (s *Service) Update(ctx context.Context, p authz.Principal, id uint, req JobRequest) (*JobInfo, error) {
	job, err := s.editableJob(ctx, p, id)
	if err != nil {
		return nil, err
	}
	if err := s.apply(ctx, p, &job, req); err != nil {
		return nil, err
	}
	return s.describeOne(ctx, p, job)
}

func (s *Service) Delete(ctx context.Context, p authz.Principal, id uint) (Job, error) {
	job, err := s.editableJob(ctx, p, id)
	if err != nil {
		return Job{}, err
	}
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var running int64
		if err := tx.Model(&Run{}).Where("job_id = ? AND outcome = ?", id, RunRunning).Count(&running).Error; err != nil {
			return err
		}
		if running > 0 {
			return ErrJobRunInProgress
		}
		return tx.Delete(&job).Error
	})
	return job, err
}

func (s *Service) Pause(ctx context.Context, p authz.Principal, id uint) (*JobInfo, error) {
	job, err := s.visibleJob(ctx, p, id)
	if err != nil {
		return nil, err
	}
	if job.PausedAt == nil {
		now := time.Now()
		pausedBy := p.UserID()
		job.PausedAt, job.PausedByUserID, job.PausedReason, job.NextRunAt = &now, &pausedBy, "", nil
		if err := s.db.WithContext(ctx).Model(&job).Select("paused_at", "paused_by_user_id", "paused_reason", "next_run_at").Updates(&job).Error; err != nil {
			return nil, fmt.Errorf("failed to pause scheduled job: %w", err)
		}
	}
	return s.describeOne(ctx, p, job)
}

func (s *Service) RunNow(ctx context.Context, p authz.Principal, id uint) (Job, *JobRunSummary, error) {
	job, err := s.operableJob(ctx, p, id)
	if err != nil {
		return Job{}, nil, err
	}
	run, err := s.runner.RunNow(job, p.UserID())
	if err != nil {
		return Job{}, nil, err
	}
	usernames, err := s.usernames(ctx, triggeredBy(*run))
	if err != nil {
		return Job{}, nil, err
	}
	summary := summarise(*run, usernames)
	return job, &summary, nil
}

func (s *Service) Resume(ctx context.Context, p authz.Principal, id uint) (*JobInfo, error) {
	job, err := s.operableJob(ctx, p, id)
	if err != nil {
		return nil, err
	}
	if job.PausedAt != nil {
		now := time.Now()
		sched, err := newSchedule(job.CronExpression, job.Timezone, job.WindowEnd, now)
		if err != nil {
			return nil, err
		}
		next, err := sched.nextAfter(now)
		if err != nil {
			return nil, err
		}
		job.PausedAt, job.PausedByUserID, job.PausedReason, job.NextRunAt = nil, nil, "", &next
		if err := s.db.WithContext(ctx).Model(&job).Select("paused_at", "paused_by_user_id", "paused_reason", "next_run_at").Updates(&job).Error; err != nil {
			return nil, fmt.Errorf("failed to resume scheduled job: %w", err)
		}
	}
	return s.describeOne(ctx, p, job)
}

func (s *Service) apply(ctx context.Context, p authz.Principal, job *Job, req JobRequest) error {
	now := time.Now()
	sched, err := newSchedule(req.CronExpression, req.Timezone, req.WindowEnd, now)
	if err != nil {
		return err
	}
	targets := make([]JobTarget, 0, len(req.Targets))
	var serverIDs []uint
	for position, target := range req.Targets {
		steps := make([]JobStep, 0, len(target.Steps))
		for stepPosition, step := range target.Steps {
			steps = append(steps, JobStep{
				Position:        stepPosition,
				Type:            step.Type,
				Operation:       step.Operation,
				Services:        step.Services,
				Arguments:       step.Arguments,
				TimeoutSeconds:  step.TimeoutSeconds,
				SettleSeconds:   step.SettleSeconds,
				RunAfterFailure: step.RunAfterFailure,
			})
		}
		targets = append(targets, JobTarget{
			Position:          position,
			ServerID:          target.ServerID,
			StackName:         target.StackName,
			ContinueOnFailure: target.ContinueOnFailure,
			Steps:             steps,
		})
		if !slices.Contains(serverIDs, target.ServerID) {
			serverIDs = append(serverIDs, target.ServerID)
		}
	}
	var existing int64
	if err := s.db.WithContext(ctx).Model(&server.Server{}).Where("id IN ?", serverIDs).Count(&existing).Error; err != nil {
		return fmt.Errorf("failed to read servers: %w", err)
	}
	if existing != int64(len(serverIDs)) {
		return ErrJobNotPermitted
	}
	found, err := s.destinations.Exist(ctx, req.DestinationIDs)
	if err != nil {
		return err
	}
	if !found {
		return ErrDestinationMissing
	}
	destinations := make([]JobDestination, 0, len(req.DestinationIDs))
	for _, id := range req.DestinationIDs {
		destinations = append(destinations, JobDestination{DestinationID: id})
	}
	for _, target := range targets {
		allowed, err := s.holds(p, target.ServerID, target.StackName, permissionsFor(target.Steps)...)
		if err != nil {
			return err
		}
		if !allowed {
			return ErrJobNotPermitted
		}
	}

	job.Name = req.Name
	job.CronExpression = req.CronExpression
	job.Timezone = req.Timezone
	job.WindowEnd = req.WindowEnd
	job.NotifyOn = req.NotifyOn
	next, err := sched.nextAfter(now)
	if err != nil {
		return err
	}
	if job.ID == 0 {
		job.NextRunAt = &next
		job.Targets = targets
		job.Destinations = destinations
		return s.db.WithContext(ctx).Create(job).Error
	}
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(job).
			Select("name", "cron_expression", "timezone", "window_end", "notify_on").
			Updates(job).Error; err != nil {
			return err
		}
		if err := tx.Model(&Job{}).Where("id = ? AND paused_at IS NULL", job.ID).Update("next_run_at", next).Error; err != nil {
			return err
		}
		previous := tx.Model(&JobTarget{}).Select("id").Where("job_id = ?", job.ID)
		if err := tx.Where("target_id IN (?)", previous).Delete(&JobStep{}).Error; err != nil {
			return err
		}
		if err := tx.Where("job_id = ?", job.ID).Delete(&JobTarget{}).Error; err != nil {
			return err
		}
		if err := tx.Where("job_id = ?", job.ID).Delete(&JobDestination{}).Error; err != nil {
			return err
		}
		for i := range targets {
			targets[i].JobID = job.ID
		}
		if err := tx.Create(&targets).Error; err != nil {
			return err
		}
		if len(destinations) > 0 {
			for i := range destinations {
				destinations[i].JobID = job.ID
			}
			if err := tx.Create(&destinations).Error; err != nil {
				return err
			}
		}
		return withJobChildren(tx).First(job, job.ID).Error
	})
}

func withJobChildren(tx *gorm.DB) *gorm.DB {
	return tx.
		Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Preload("Targets.Steps", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Preload("Destinations", func(tx *gorm.DB) *gorm.DB { return tx.Order("id") })
}

func (s *Service) jobsQuery(ctx context.Context) *gorm.DB {
	return withJobChildren(s.db.WithContext(ctx))
}

func permissionsFor(steps []JobStep) []string {
	required := []string{permnames.SchedulesManage, permnames.StacksRead}
	for _, step := range steps {
		if step.Type == StepWaitHealthy {
			continue
		}
		permission := permnames.StacksManage
		if step.Type == StepBackup {
			permission = permnames.BackupsManage
		}
		if !slices.Contains(required, permission) {
			required = append(required, permission)
		}
	}
	return required
}

func (s *Service) visibleJob(ctx context.Context, p authz.Principal, id uint) (Job, error) {
	var job Job
	err := s.jobsQuery(ctx).First(&job, id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return Job{}, ErrJobNotFound
	}
	if err != nil {
		return Job{}, fmt.Errorf("failed to read scheduled job: %w", err)
	}
	ok, err := s.canSee(p, job)
	if err != nil {
		return Job{}, err
	}
	if !ok {
		return Job{}, ErrJobNotFound
	}
	return job, nil
}

func (s *Service) editableJob(ctx context.Context, p authz.Principal, id uint) (Job, error) {
	job, err := s.visibleJob(ctx, p, id)
	if err != nil {
		return Job{}, err
	}
	if !canEdit(p, job) {
		return Job{}, ErrJobNotEditable
	}
	return job, nil
}

func (s *Service) operableJob(ctx context.Context, p authz.Principal, id uint) (Job, error) {
	job, err := s.visibleJob(ctx, p, id)
	if err != nil {
		return Job{}, err
	}
	allowed, err := s.mayOperate(p, job)
	if err != nil {
		return Job{}, err
	}
	if !allowed {
		return Job{}, ErrJobNotOperable
	}
	return job, nil
}

func (s *Service) mayOperate(p authz.Principal, job Job) (bool, error) {
	if p.IsAdmin() {
		return true, nil
	}
	for _, target := range job.Targets {
		allowed, err := s.holds(p, target.ServerID, target.StackName, permissionsFor(target.Steps)...)
		if err != nil || !allowed {
			return false, err
		}
	}
	return len(job.Targets) > 0, nil
}

func canEdit(p authz.Principal, job Job) bool {
	return p.IsAdmin() || job.OwnerUserID == p.UserID()
}

func (s *Service) canSee(p authz.Principal, job Job) (bool, error) {
	if canEdit(p, job) {
		return true, nil
	}
	for _, target := range job.Targets {
		allowed, err := s.holds(p, target.ServerID, target.StackName, permnames.SchedulesManage)
		if err != nil || !allowed {
			return false, err
		}
	}
	return len(job.Targets) > 0, nil
}

func (s *Service) holds(p authz.Principal, serverID uint, stackName string, permissions ...string) (bool, error) {
	for _, permission := range permissions {
		allowed, err := s.authorizer.HasStackPermission(p, serverID, stackName, permission)
		if err != nil {
			return false, fmt.Errorf("failed to check permission: %w", err)
		}
		if !allowed {
			return false, nil
		}
	}
	return true, nil
}

func (s *Service) describeOne(ctx context.Context, p authz.Principal, job Job) (*JobInfo, error) {
	infos, err := s.describe(ctx, p, []Job{job})
	if err != nil {
		return nil, err
	}
	return &infos[0], nil
}

func (s *Service) describe(ctx context.Context, p authz.Principal, jobs []Job) ([]JobInfo, error) {
	var serverIDs, userIDs, destinationIDs []uint
	for _, job := range jobs {
		destinationIDs = append(destinationIDs, job.destinationIDs()...)
		userIDs = append(userIDs, job.OwnerUserID)
		if job.PausedByUserID != nil {
			userIDs = append(userIDs, *job.PausedByUserID)
		}
		for _, target := range job.Targets {
			serverIDs = append(serverIDs, target.ServerID)
		}
	}
	serverNames, err := s.serverNames(ctx, serverIDs)
	if err != nil {
		return nil, err
	}
	deleted, err := s.deletedServers(ctx, serverIDs)
	if err != nil {
		return nil, err
	}
	destinationNames, err := s.destinations.Names(ctx, destinationIDs)
	if err != nil {
		return nil, err
	}

	lastRuns := make(map[uint]Run, len(jobs))
	for _, job := range jobs {
		var last Run
		if err := s.db.WithContext(ctx).Where("job_id = ?", job.ID).Order("id DESC").Limit(1).Find(&last).Error; err != nil {
			return nil, fmt.Errorf("failed to read the last scheduled job run: %w", err)
		}
		if last.ID != 0 {
			lastRuns[job.ID] = last
			userIDs = append(userIDs, triggeredBy(last)...)
		}
	}
	usernames, err := s.usernames(ctx, userIDs)
	if err != nil {
		return nil, err
	}

	infos := make([]JobInfo, 0, len(jobs))
	for _, job := range jobs {
		canOperate, err := s.mayOperate(p, job)
		if err != nil {
			return nil, err
		}
		info := JobInfo{
			ID:             job.ID,
			Name:           job.Name,
			Targets:        make([]JobTargetInfo, 0, len(job.Targets)),
			CronExpression: job.CronExpression,
			Timezone:       job.Timezone,
			WindowEnd:      job.WindowEnd,
			Owner:          UserRef{ID: job.OwnerUserID, Username: usernames[job.OwnerUserID]},
			PausedAt:       job.PausedAt,
			PausedReason:   job.PausedReason,
			NextRuns:       []time.Time{},
			NotifyOn:       job.NotifyOn,
			Destinations:   make([]notifications.DestinationOption, 0, len(job.Destinations)),
			CanEdit:        canEdit(p, job),
			CanOperate:     canOperate,
			CreatedAt:      job.CreatedAt,
			UpdatedAt:      job.UpdatedAt,
		}
		for _, id := range job.destinationIDs() {
			if option, ok := destinationNames[id]; ok {
				info.Destinations = append(info.Destinations, option)
			}
		}
		for _, target := range job.Targets {
			targetInfo := JobTargetInfo{
				ServerID:          target.ServerID,
				ServerName:        serverNames[target.ServerID],
				ServerDeleted:     deleted[target.ServerID],
				StackName:         target.StackName,
				ContinueOnFailure: target.ContinueOnFailure,
				Steps:             make([]JobStepInfo, 0, len(target.Steps)),
			}
			for _, step := range target.Steps {
				targetInfo.Steps = append(targetInfo.Steps, JobStepInfo{
					Type:            step.Type,
					Operation:       step.Operation,
					Services:        nonNil(step.Services),
					Arguments:       nonNil(step.Arguments),
					TimeoutSeconds:  step.TimeoutSeconds,
					SettleSeconds:   step.SettleSeconds,
					RunAfterFailure: step.RunAfterFailure,
				})
			}
			info.Targets = append(info.Targets, targetInfo)
		}
		if job.PausedByUserID != nil {
			info.PausedBy = &UserRef{ID: *job.PausedByUserID, Username: usernames[*job.PausedByUserID]}
		}
		if job.NextRunAt != nil {
			if sched, err := newSchedule(job.CronExpression, job.Timezone, job.WindowEnd, *job.NextRunAt); err == nil {
				info.NextRuns = sched.runsFrom(*job.NextRunAt, upcomingRunCount)
			}
		}
		if last, ok := lastRuns[job.ID]; ok {
			summary := summarise(last, usernames)
			info.LastRun = &summary
		}
		infos = append(infos, info)
	}
	sort.SliceStable(infos, func(i, j int) bool { return infos[i].Name < infos[j].Name })
	return infos, nil
}

func (s *Service) serverNames(ctx context.Context, ids []uint) (map[uint]string, error) {
	names := make(map[uint]string, len(ids))
	if len(ids) == 0 {
		return names, nil
	}
	var servers []server.Server
	if err := s.db.WithContext(ctx).Unscoped().Select("id", "name").Where("id IN ?", ids).Find(&servers).Error; err != nil {
		return nil, fmt.Errorf("failed to read server names: %w", err)
	}
	for _, srv := range servers {
		names[srv.ID] = srv.Name
	}
	return names, nil
}

func (s *Service) deletedServers(ctx context.Context, ids []uint) (map[uint]bool, error) {
	deleted := make(map[uint]bool, len(ids))
	if len(ids) == 0 {
		return deleted, nil
	}
	var gone []uint
	if err := s.db.WithContext(ctx).Unscoped().Model(&server.Server{}).Where("id IN ? AND deleted_at IS NOT NULL", ids).Pluck("id", &gone).Error; err != nil {
		return nil, fmt.Errorf("failed to read deleted servers: %w", err)
	}
	for _, id := range gone {
		deleted[id] = true
	}
	return deleted, nil
}

func nonNil[T any](values []T) []T {
	if values == nil {
		return []T{}
	}
	return values
}

func (s *Service) usernames(ctx context.Context, ids []uint) (map[uint]string, error) {
	names := make(map[uint]string, len(ids))
	if len(ids) == 0 {
		return names, nil
	}
	var users []user.User
	if err := s.db.WithContext(ctx).Unscoped().Select("id", "username").Where("id IN ?", ids).Find(&users).Error; err != nil {
		return nil, fmt.Errorf("failed to read usernames: %w", err)
	}
	for _, u := range users {
		names[u.ID] = u.Username
	}
	return names, nil
}

func triggeredBy(runs ...Run) []uint {
	var ids []uint
	for _, run := range runs {
		if run.TriggeredByUserID != nil {
			ids = append(ids, *run.TriggeredByUserID)
		}
	}
	return ids
}

func summarise(run Run, usernames map[uint]string) JobRunSummary {
	summary := JobRunSummary{
		ID:           run.ID,
		ScheduledFor: run.ScheduledFor,
		StartedAt:    run.StartedAt,
		FinishedAt:   run.FinishedAt,
		Outcome:      run.Outcome,
		Reason:       run.Reason,
	}
	if run.TriggeredByUserID != nil {
		summary.TriggeredBy = &UserRef{ID: *run.TriggeredByUserID, Username: usernames[*run.TriggeredByUserID]}
	}
	return summary
}
