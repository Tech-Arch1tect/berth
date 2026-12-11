package schedules

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"time"

	"berth/internal/domain/authz"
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

type Service struct {
	db         *gorm.DB
	authorizer stackAuthorizer
	runner     manualRunner
}

func NewService(db *gorm.DB, authorizer stackAuthorizer, runner manualRunner) *Service {
	return &Service{db: db, authorizer: authorizer, runner: runner}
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

func (s *Service) Get(ctx context.Context, p authz.Principal, id uint) (*JobDetail, error) {
	job, err := s.visibleJob(ctx, p, id)
	if err != nil {
		return nil, err
	}
	infos, err := s.describe(ctx, p, []Job{job})
	if err != nil {
		return nil, err
	}
	var runs []Run
	if err := s.db.WithContext(ctx).Where("job_id = ?", id).Order("id DESC").Limit(recentRunCount).Find(&runs).Error; err != nil {
		return nil, fmt.Errorf("failed to read scheduled job runs: %w", err)
	}
	usernames, err := s.usernames(ctx, triggeredBy(runs...))
	if err != nil {
		return nil, err
	}
	detail := &JobDetail{JobInfo: infos[0], RecentRuns: make([]JobRunSummary, 0, len(runs))}
	for _, run := range runs {
		detail.RecentRuns = append(detail.RecentRuns, summarise(run, usernames))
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
	detail := &JobRunDetail{JobRunSummary: summarise(run, usernames), Targets: make([]JobRunTargetInfo, 0, len(run.Targets))}
	for _, target := range run.Targets {
		detail.Targets = append(detail.Targets, JobRunTargetInfo{
			ServerID:           target.ServerID,
			ServerName:         names[target.ServerID],
			Position:           target.Position,
			State:              target.State,
			Reason:             target.Reason,
			PullOperationLogID: target.PullOperationLogID,
			UpOperationLogID:   target.UpOperationLogID,
		})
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
		job.PausedAt, job.PausedByUserID, job.NextRunAt = &now, &pausedBy, nil
		if err := s.db.WithContext(ctx).Model(&job).Select("paused_at", "paused_by_user_id", "next_run_at").Updates(&job).Error; err != nil {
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
		job.PausedAt, job.PausedByUserID, job.NextRunAt = nil, nil, &next
		if err := s.db.WithContext(ctx).Model(&job).Select("paused_at", "paused_by_user_id", "next_run_at").Updates(&job).Error; err != nil {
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
	for _, serverID := range req.ServerIDs {
		allowed, err := s.holds(p, serverID, req.StackName, updatePermissions...)
		if err != nil {
			return err
		}
		if !allowed {
			return ErrJobNotPermitted
		}
	}

	job.Name = req.Name
	job.StackName = req.StackName
	job.CronExpression = req.CronExpression
	job.Timezone = req.Timezone
	job.WindowEnd = req.WindowEnd
	job.SettleSeconds = req.SettleSeconds
	job.TimeoutSeconds = req.TimeoutSeconds
	next, err := sched.nextAfter(now)
	if err != nil {
		return err
	}
	servers := make([]JobServer, 0, len(req.ServerIDs))
	for position, serverID := range req.ServerIDs {
		servers = append(servers, JobServer{ServerID: serverID, Position: position})
	}

	if job.ID == 0 {
		job.NextRunAt = &next
		job.Servers = servers
		return s.db.WithContext(ctx).Create(job).Error
	}
	return s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(job).
			Select("name", "stack_name", "cron_expression", "timezone", "window_end", "settle_seconds", "timeout_seconds").
			Updates(job).Error; err != nil {
			return err
		}
		if err := tx.Model(&Job{}).Where("id = ? AND paused_at IS NULL", job.ID).Update("next_run_at", next).Error; err != nil {
			return err
		}
		if err := tx.Where("job_id = ?", job.ID).Delete(&JobServer{}).Error; err != nil {
			return err
		}
		for i := range servers {
			servers[i].JobID = job.ID
		}
		if err := tx.Create(&servers).Error; err != nil {
			return err
		}
		return tx.Preload("Servers", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).First(job, job.ID).Error
	})
}

func (s *Service) jobsQuery(ctx context.Context) *gorm.DB {
	return s.db.WithContext(ctx).Preload("Servers", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") })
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
	for _, target := range job.Servers {
		allowed, err := s.holds(p, target.ServerID, job.StackName, updatePermissions...)
		if err != nil || !allowed {
			return false, err
		}
	}
	return len(job.Servers) > 0, nil
}

func canEdit(p authz.Principal, job Job) bool {
	return p.IsAdmin() || job.OwnerUserID == p.UserID()
}

func (s *Service) canSee(p authz.Principal, job Job) (bool, error) {
	if canEdit(p, job) {
		return true, nil
	}
	for _, target := range job.Servers {
		allowed, err := s.holds(p, target.ServerID, job.StackName, permnames.SchedulesManage)
		if err != nil || !allowed {
			return false, err
		}
	}
	return len(job.Servers) > 0, nil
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
	var serverIDs, userIDs []uint
	for _, job := range jobs {
		userIDs = append(userIDs, job.OwnerUserID)
		if job.PausedByUserID != nil {
			userIDs = append(userIDs, *job.PausedByUserID)
		}
		for _, target := range job.Servers {
			serverIDs = append(serverIDs, target.ServerID)
		}
	}
	serverNames, err := s.serverNames(ctx, serverIDs)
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
			StackName:      job.StackName,
			Servers:        make([]JobServerInfo, 0, len(job.Servers)),
			CronExpression: job.CronExpression,
			Timezone:       job.Timezone,
			WindowEnd:      job.WindowEnd,
			SettleSeconds:  job.SettleSeconds,
			TimeoutSeconds: job.TimeoutSeconds,
			Owner:          UserRef{ID: job.OwnerUserID, Username: usernames[job.OwnerUserID]},
			PausedAt:       job.PausedAt,
			NextRuns:       []time.Time{},
			CanEdit:        canEdit(p, job),
			CanOperate:     canOperate,
			CreatedAt:      job.CreatedAt,
			UpdatedAt:      job.UpdatedAt,
		}
		for _, target := range job.Servers {
			info.Servers = append(info.Servers, JobServerInfo{ServerID: target.ServerID, ServerName: serverNames[target.ServerID]})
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
