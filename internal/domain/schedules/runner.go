package schedules

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/operations"
	"berth/internal/domain/rbac/permnames"
	"berth/internal/domain/stack"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

const (
	dispatchInterval   = 30 * time.Second
	lateRunTolerance   = 2 * time.Minute
	healthPollInterval = 2 * time.Second
)

var updatePermissions = []string{permnames.SchedulesManage, permnames.StacksManage, permnames.StacksRead}

type runAuthorizer interface {
	PrincipalForUser(userID uint) (authz.Principal, error)
	HasStackPermission(p authz.Principal, serverID uint, stackname, permission string) (bool, error)
}

type operationRunner interface {
	RunOperation(ctx context.Context, p authz.Principal, serverID uint, stackname string, req operations.OperationRequest) (uint, error)
}

type stackInspector interface {
	GetStackDetails(ctx context.Context, p authz.Principal, serverID uint, stackname string) (*stack.StackDetails, error)
}

type Runner struct {
	db         *gorm.DB
	authorizer runAuthorizer
	operations operationRunner
	stacks     stackInspector
	logger     *zap.Logger
	ctx        context.Context
	cancel     context.CancelFunc
}

func NewRunner(db *gorm.DB, authorizer runAuthorizer, operations operationRunner, stacks stackInspector, logger *zap.Logger) *Runner {
	ctx, cancel := context.WithCancel(context.Background())
	return &Runner{
		db:         db,
		authorizer: authorizer,
		operations: operations,
		stacks:     stacks,
		logger:     logger,
		ctx:        ctx,
		cancel:     cancel,
	}
}

func (r *Runner) Start() {
	if err := r.markInterruptedRuns(); err != nil {
		r.logger.Error("failed to mark interrupted scheduled job runs", zap.Error(err))
	}
	go r.loop()
}

func (r *Runner) Stop() {
	r.cancel()
}

func (r *Runner) loop() {
	ticker := time.NewTicker(dispatchInterval)
	defer ticker.Stop()
	for {
		select {
		case <-ticker.C:
			go r.RunDue(r.ctx, time.Now())
		case <-r.ctx.Done():
			return
		}
	}
}

func (r *Runner) markInterruptedRuns() error {
	return r.db.Transaction(func(tx *gorm.DB) error {
		leftover := tx.Model(&Run{}).Select("id").Where("outcome = ?", RunRunning)
		if err := tx.Model(&RunTarget{}).
			Where("run_id IN (?) AND state IN ?", leftover, []string{TargetPending, TargetRunning}).
			Update("state", TargetNotReached).Error; err != nil {
			return err
		}
		return tx.Model(&Run{}).Where("outcome = ?", RunRunning).Updates(map[string]any{
			"outcome":     RunInterrupted,
			"reason":      "Berth stopped during the run",
			"finished_at": time.Now(),
		}).Error
	})
}

func (r *Runner) RunDue(ctx context.Context, now time.Time) {
	var jobs []Job
	if err := r.db.WithContext(ctx).
		Preload("Servers", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Where("paused_at IS NULL AND next_run_at <= ?", now).
		Find(&jobs).Error; err != nil {
		r.logger.Error("failed to read due scheduled jobs", zap.Error(err))
		return
	}

	var wg sync.WaitGroup
	for _, job := range jobs {
		sched, err := newSchedule(job.CronExpression, job.Timezone, job.WindowEnd, now)
		if err != nil {
			r.logger.Error("scheduled job has an unusable schedule", zap.Uint("job_id", job.ID), zap.Error(err))
			continue
		}
		run, err := r.claim(ctx, job, sched, now)
		if err != nil {
			r.logger.Error("failed to start scheduled job run", zap.Uint("job_id", job.ID), zap.Error(err))
			continue
		}
		if run == nil || run.Outcome != RunRunning {
			continue
		}
		windowEnd, _ := sched.windowEndFor(run.ScheduledFor)
		wg.Go(func() { r.execute(ctx, job, windowEnd, run) })
	}
	wg.Wait()
}

func (r *Runner) claim(ctx context.Context, job Job, sched schedule, now time.Time) (*Run, error) {
	scheduledFor := *job.NextRunAt
	next, err := sched.nextAfter(now)
	if err != nil {
		return nil, err
	}

	var run *Run
	err = r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		claimed := tx.Model(&Job{}).
			Where("id = ? AND next_run_at = ? AND paused_at IS NULL", job.ID, scheduledFor).
			Update("next_run_at", next)
		if claimed.Error != nil || claimed.RowsAffected == 0 {
			return claimed.Error
		}

		outcome, reason, err := startingOutcome(tx, job, sched, scheduledFor, now)
		if err != nil {
			return err
		}
		run = &Run{JobID: job.ID, ScheduledFor: scheduledFor, StartedAt: now, Outcome: outcome, Reason: reason}
		if outcome != RunRunning {
			run.FinishedAt = &now
			return tx.Create(run).Error
		}
		for _, server := range job.Servers {
			run.Targets = append(run.Targets, RunTarget{ServerID: server.ServerID, Position: server.Position, State: TargetPending})
		}
		return tx.Create(run).Error
	})
	return run, err
}

func (r *Runner) RunNow(job Job, userID uint) (*Run, error) {
	now := time.Now()
	run := &Run{JobID: job.ID, ScheduledFor: now, StartedAt: now, Outcome: RunRunning, TriggeredByUserID: &userID}
	err := r.db.Transaction(func(tx *gorm.DB) error {
		locked := tx.Exec("UPDATE scheduled_jobs SET id = id WHERE id = ?", job.ID)
		if locked.Error != nil {
			return locked.Error
		}
		if locked.RowsAffected == 0 {
			return ErrJobNotFound
		}
		running, err := hasRunningRun(tx, job.ID)
		if err != nil {
			return err
		}
		if running {
			return ErrJobRunInProgress
		}
		for _, server := range job.Servers {
			run.Targets = append(run.Targets, RunTarget{ServerID: server.ServerID, Position: server.Position, State: TargetPending})
		}
		return tx.Create(run).Error
	})
	if err != nil {
		return nil, err
	}
	go r.execute(r.ctx, job, time.Time{}, run)
	return run, nil
}

func hasRunningRun(tx *gorm.DB, jobID uint) (bool, error) {
	var running int64
	err := tx.Model(&Run{}).Where("job_id = ? AND outcome = ?", jobID, RunRunning).Count(&running).Error
	return running > 0, err
}

func startingOutcome(tx *gorm.DB, job Job, sched schedule, scheduledFor, now time.Time) (string, string, error) {
	running, err := hasRunningRun(tx, job.ID)
	if err != nil {
		return "", "", err
	}
	if running {
		return RunSkipped, "the previous run was still going", nil
	}
	if now.Sub(scheduledFor) > lateRunTolerance {
		end, hasWindow := sched.windowEndFor(scheduledFor)
		if !hasWindow || !now.Before(end) {
			return RunMissed, "the run could not start within two minutes of its scheduled time", nil
		}
	}
	return RunRunning, "", nil
}

func (r *Runner) execute(ctx context.Context, job Job, windowEnd time.Time, run *Run) {
	outcome, reason := r.updateServers(ctx, job, windowEnd, run)
	if ctx.Err() != nil {
		return
	}
	if err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&RunTarget{}).
			Where("run_id = ? AND state = ?", run.ID, TargetPending).
			Update("state", TargetNotReached).Error; err != nil {
			return err
		}
		return tx.Model(run).Updates(map[string]any{
			"outcome":     outcome,
			"reason":      reason,
			"finished_at": time.Now(),
		}).Error
	}); err != nil {
		r.logger.Error("failed to record scheduled job run result", zap.Uint("run_id", run.ID), zap.Error(err))
	}
}

func (r *Runner) updateServers(ctx context.Context, job Job, windowEnd time.Time, run *Run) (string, string) {
	actorID, loadFailure, skipReason := job.OwnerUserID, "the job's owner could not be loaded", "the owner no longer has permission to update this stack"
	if run.TriggeredByUserID != nil {
		actorID, loadFailure, skipReason = *run.TriggeredByUserID, "the user who started the run could not be loaded", "the user who started the run has no permission to update this stack"
	}
	actor, err := r.authorizer.PrincipalForUser(actorID)
	if err != nil {
		r.logger.Warn("scheduled job user could not be loaded", zap.Uint("job_id", job.ID), zap.Uint("user_id", actorID), zap.Error(err))
		return RunFailed, loadFailure
	}

	skipped := false
	for i := range run.Targets {
		target := &run.Targets[i]
		var current Job
		if err := r.db.Select("paused_at").First(&current, job.ID).Error; err != nil {
			r.logger.Error("failed to read scheduled job", zap.Uint("job_id", job.ID), zap.Error(err))
			return RunFailed, "the job could not be read"
		}
		if current.PausedAt != nil && current.PausedAt.After(run.StartedAt) {
			return RunStopped, "the job was paused"
		}
		if !windowEnd.IsZero() && !time.Now().Before(windowEnd) {
			return RunUnfinished, "the window ended before every server was updated"
		}

		allowed, err := r.mayUpdate(actor, target.ServerID, job.StackName)
		if err != nil {
			r.logger.Error("failed to check scheduled job permissions", zap.Uint("job_id", job.ID), zap.Error(err))
			r.recordTarget(target, TargetFailed, "permissions could not be checked")
			return RunFailed, "permissions could not be checked"
		}
		if !allowed {
			r.recordTarget(target, TargetSkipped, skipReason)
			skipped = true
			continue
		}

		r.recordTarget(target, TargetRunning, "")
		if reason := r.updateServer(ctx, actor, job, target); reason != "" {
			if ctx.Err() != nil {
				return RunInterrupted, ""
			}
			r.recordTarget(target, TargetFailed, reason)
			return RunFailed, reason
		}
		r.recordTarget(target, TargetSucceeded, "")
	}
	if skipped {
		return RunPartial, "servers were skipped"
	}
	return RunSucceeded, ""
}

func (r *Runner) mayUpdate(actor authz.Principal, serverID uint, stackName string) (bool, error) {
	for _, permission := range updatePermissions {
		allowed, err := r.authorizer.HasStackPermission(actor, serverID, stackName, permission)
		if err != nil || !allowed {
			return false, err
		}
	}
	return true, nil
}

func (r *Runner) updateServer(ctx context.Context, owner authz.Principal, job Job, target *RunTarget) string {
	pullLogID, err := r.operations.RunOperation(ctx, owner, target.ServerID, job.StackName, operations.OperationRequest{Command: "pull"})
	if pullLogID != 0 {
		target.PullOperationLogID = &pullLogID
	}
	if err != nil {
		return r.describeOperationError("pull", target, err)
	}

	upLogID, err := r.operations.RunOperation(ctx, owner, target.ServerID, job.StackName, operations.OperationRequest{Command: "up"})
	if upLogID != 0 {
		target.UpOperationLogID = &upLogID
	}
	if err != nil {
		return r.describeOperationError("up", target, err)
	}

	return r.waitUntilSettled(ctx, owner, job, target.ServerID)
}

func (r *Runner) describeOperationError(command string, target *RunTarget, err error) string {
	var rejected *operations.OperationRejectedError
	switch {
	case errors.As(err, &rejected):
		return fmt.Sprintf("%s was refused: %s", command, rejected.Reason)
	case errors.Is(err, operations.ErrOperationFailed), errors.Is(err, operations.ErrOperationIncomplete):
		return fmt.Sprintf("%s: %s", command, err.Error())
	default:
		r.logger.Warn("scheduled job operation failed", zap.String("command", command), zap.Uint("server_id", target.ServerID), zap.Error(err))
		return fmt.Sprintf("%s could not be run on the server", command)
	}
}

func (r *Runner) waitUntilSettled(ctx context.Context, owner authz.Principal, job Job, serverID uint) string {
	deadline := time.Now().Add(time.Duration(job.TimeoutSeconds) * time.Second)
	watch := newSettleWatch(time.Duration(job.SettleSeconds) * time.Second)
	for {
		waiting := "stack details could not be read"
		details, err := r.stacks.GetStackDetails(ctx, owner, serverID, job.StackName)
		if err == nil {
			settled, failure, pending := watch.observe(details, time.Now())
			if failure != "" {
				return failure
			}
			if settled {
				return ""
			}
			waiting = pending
		}
		if !time.Now().Before(deadline) {
			return fmt.Sprintf("not settled within %d seconds: %s", job.TimeoutSeconds, waiting)
		}
		select {
		case <-ctx.Done():
			return "Berth stopped during the run"
		case <-time.After(healthPollInterval):
		}
	}
}

func (r *Runner) recordTarget(target *RunTarget, state, reason string) {
	target.State = state
	target.Reason = reason
	if err := r.db.Model(target).Updates(map[string]any{
		"state":                 state,
		"reason":                reason,
		"pull_operation_log_id": target.PullOperationLogID,
		"up_operation_log_id":   target.UpOperationLogID,
	}).Error; err != nil {
		r.logger.Error("failed to record scheduled job target", zap.Uint("target_id", target.ID), zap.Error(err))
	}
}
