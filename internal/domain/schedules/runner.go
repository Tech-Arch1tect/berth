package schedules

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/backups"
	"berth/internal/domain/notifications"
	"berth/internal/domain/operationlogs"
	"berth/internal/domain/operations"
	"berth/internal/domain/server"
	"berth/internal/domain/stack"
	"berth/internal/domain/user"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

const (
	dispatchInterval   = 30 * time.Second
	lateRunTolerance   = 2 * time.Minute
	healthPollInterval = 2 * time.Second

	notificationDrainTimeout = 10 * time.Second
)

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

type runNotifier interface {
	Deliver(ctx context.Context, ids []uint, subject string, message notifications.Message) []notifications.Delivery
}

type Runner struct {
	db         *gorm.DB
	authorizer runAuthorizer
	operations operationRunner
	stacks     stackInspector
	notifier   runNotifier
	appURL     string
	logger     *zap.Logger
	ctx        context.Context
	cancel     context.CancelFunc
	notifying  sync.WaitGroup
}

func NewRunner(db *gorm.DB, authorizer runAuthorizer, operations operationRunner, stacks stackInspector, notifier runNotifier, appURL string, logger *zap.Logger) *Runner {
	ctx, cancel := context.WithCancel(context.Background())
	return &Runner{
		db:         db,
		authorizer: authorizer,
		operations: operations,
		stacks:     stacks,
		notifier:   notifier,
		appURL:     strings.TrimRight(appURL, "/"),
		logger:     logger,
		ctx:        ctx,
		cancel:     cancel,
	}
}

func (r *Runner) Start() {
	interrupted, err := r.markInterruptedRuns()
	if err != nil {
		r.logger.Error("failed to mark interrupted scheduled job runs", zap.Error(err))
	}
	for _, runID := range interrupted {
		r.notifyRun(runID)
	}
	go r.loop()
}

func (r *Runner) Stop() {
	r.cancel()
	done := make(chan struct{})
	go func() {
		r.notifying.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(notificationDrainTimeout):
		r.logger.Warn("stopped before every scheduled job notification was sent")
	}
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

func (r *Runner) markInterruptedRuns() ([]uint, error) {
	var interrupted []uint
	err := r.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&Run{}).Where("outcome = ?", RunRunning).Pluck("id", &interrupted).Error; err != nil {
			return err
		}
		if len(interrupted) == 0 {
			return nil
		}
		leftover := tx.Model(&Run{}).Select("id").Where("outcome = ?", RunRunning)
		leftoverTargets := tx.Model(&RunTarget{}).Select("id").Where("run_id IN (?)", leftover)
		if err := tx.Model(&RunStep{}).
			Where("run_target_id IN (?) AND state IN ?", leftoverTargets, []string{TargetPending, TargetRunning}).
			Update("state", TargetNotReached).Error; err != nil {
			return err
		}
		if err := tx.Model(&RunTarget{}).
			Where("run_id IN (?) AND state IN ?", leftover, []string{TargetPending, TargetRunning}).
			Update("state", TargetNotReached).Error; err != nil {
			return err
		}
		return tx.Model(&Run{}).Where("id IN ?", interrupted).Updates(map[string]any{
			"outcome":     RunInterrupted,
			"reason":      "Berth stopped during the run",
			"finished_at": time.Now(),
		}).Error
	})
	return interrupted, err
}

func (r *Runner) RunDue(ctx context.Context, now time.Time) {
	var jobs []Job
	if err := withJobChildren(r.db.WithContext(ctx)).
		Where("paused_at IS NULL AND next_run_at <= ?", now).
		Find(&jobs).Error; err != nil {
		r.logger.Error("failed to read due scheduled jobs", zap.Error(err))
		return
	}

	var wg sync.WaitGroup
	for _, job := range jobs {
		sched, err := newSchedule(job.CronExpression, job.Timezone, job.WindowEnd, now)
		if err != nil {
			r.pauseItself(ctx, job, "its schedule can no longer be used: "+err.Error())
			continue
		}
		var owners int64
		if err := r.db.WithContext(ctx).Model(&user.User{}).Where("id = ?", job.OwnerUserID).Count(&owners).Error; err != nil {
			r.logger.Error("failed to read scheduled job owner", zap.Uint("job_id", job.ID), zap.Error(err))
			continue
		}
		if owners == 0 {
			r.pauseItself(ctx, job, "the job's owner was deleted")
			continue
		}
		run, err := r.claim(ctx, job, sched, now)
		if err != nil {
			r.logger.Error("failed to start scheduled job run", zap.Uint("job_id", job.ID), zap.Error(err))
			continue
		}
		if run == nil {
			continue
		}
		if run.Outcome != RunRunning {
			r.notifyRun(run.ID)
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
		run.Targets = pendingTargets(job)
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
		run.Targets = pendingTargets(job)
		return tx.Create(run).Error
	})
	if err != nil {
		return nil, err
	}
	go r.execute(r.ctx, job, time.Time{}, run)
	return run, nil
}

func pendingTargets(job Job) []RunTarget {
	targets := make([]RunTarget, 0, len(job.Targets))
	for _, target := range job.Targets {
		targets = append(targets, RunTarget{ServerID: target.ServerID, StackName: target.StackName, Position: target.Position, State: TargetPending})
	}
	return targets
}

func (r *Runner) pauseItself(ctx context.Context, job Job, reason string) {
	paused := r.db.WithContext(ctx).Model(&Job{}).
		Where("id = ? AND paused_at IS NULL", job.ID).
		Updates(map[string]any{"paused_at": time.Now(), "paused_by_user_id": nil, "paused_reason": reason, "next_run_at": nil})
	if paused.Error != nil {
		r.logger.Error("failed to pause scheduled job", zap.Uint("job_id", job.ID), zap.Error(paused.Error))
		return
	}
	if paused.RowsAffected == 0 {
		return
	}
	r.logger.Warn("scheduled job paused itself", zap.Uint("job_id", job.ID), zap.String("reason", reason))
	r.notifyPaused(job, reason)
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
	outcome, reason := r.runTargets(ctx, job, windowEnd, run)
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
		return
	}
	r.notifyRun(run.ID)
}

func (r *Runner) runTargets(ctx context.Context, job Job, windowEnd time.Time, run *Run) (string, string) {
	actorID, loadFailure, skipReason := job.OwnerUserID, "the job's owner could not be loaded", "the owner no longer has permission to update this stack"
	if run.TriggeredByUserID != nil {
		actorID, loadFailure, skipReason = *run.TriggeredByUserID, "the user who started the run could not be loaded", "the user who started the run has no permission to update this stack"
	}
	actor, err := r.authorizer.PrincipalForUser(actorID)
	if err != nil {
		r.logger.Warn("scheduled job user could not be loaded", zap.Uint("job_id", job.ID), zap.Uint("user_id", actorID), zap.Error(err))
		return RunFailed, loadFailure
	}

	skipped, failure := false, ""
	for i := range run.Targets {
		target := &run.Targets[i]
		jobTarget := job.Targets[i]
		var current Job
		if err := r.db.Select("paused_at").First(&current, job.ID).Error; err != nil {
			r.logger.Error("failed to read scheduled job", zap.Uint("job_id", job.ID), zap.Error(err))
			return RunFailed, "the job could not be read"
		}
		if current.PausedAt != nil && current.PausedAt.After(run.StartedAt) {
			return RunStopped, "the job was paused"
		}
		if !windowEnd.IsZero() && !time.Now().Before(windowEnd) {
			if failure != "" {
				return RunFailed, failure
			}
			return RunUnfinished, "the window ended before every target was run"
		}

		reason := ""
		skip, checkFailure := r.checkTarget(ctx, actor, job.ID, jobTarget, skipReason)
		switch {
		case checkFailure != "":
			reason = checkFailure
		case skip != "":
			r.recordTarget(target, TargetSkipped, skip)
			skipped = true
			continue
		default:
			r.recordTarget(target, TargetRunning, "")
			reason = r.runSteps(ctx, actor, target, jobTarget.Steps)
			if reason != "" && ctx.Err() != nil {
				return RunInterrupted, ""
			}
		}
		if reason == "" {
			r.recordTarget(target, TargetSucceeded, "")
			continue
		}
		r.recordTarget(target, TargetFailed, reason)
		if failure == "" {
			failure = reason
		}
		if !jobTarget.ContinueOnFailure {
			return RunFailed, failure
		}
	}
	switch {
	case failure != "":
		return RunFailed, failure
	case skipped:
		return RunPartial, "targets were skipped"
	}
	return RunSucceeded, ""
}

func (r *Runner) checkTarget(ctx context.Context, actor authz.Principal, jobID uint, target JobTarget, permissionSkip string) (skip, failure string) {
	var servers int64
	if err := r.db.Model(&server.Server{}).Where("id = ?", target.ServerID).Count(&servers).Error; err != nil {
		r.logger.Error("failed to read scheduled job server", zap.Uint("server_id", target.ServerID), zap.Error(err))
		return "", "the server could not be read"
	}
	if servers == 0 {
		return "the server no longer exists", ""
	}

	for _, permission := range permissionsFor(target.Steps) {
		allowed, err := r.authorizer.HasStackPermission(actor, target.ServerID, target.StackName, permission)
		if err != nil {
			r.logger.Error("failed to check scheduled job permissions", zap.Uint("job_id", jobID), zap.Error(err))
			return "", "permissions could not be checked"
		}
		if !allowed {
			return permissionSkip, ""
		}
	}

	details, err := r.stacks.GetStackDetails(ctx, actor, target.ServerID, target.StackName)
	if errors.Is(err, stack.ErrStackNotFound) {
		return "the stack does not exist on this server", ""
	}
	if err != nil {
		r.logger.Warn("scheduled job could not read the stack", zap.Uint("job_id", jobID), zap.Uint("server_id", target.ServerID), zap.Error(err))
		return "", "the stack could not be read on this server"
	}
	for _, step := range target.Steps {
		for _, name := range step.Services {
			if !slices.ContainsFunc(details.Services, func(service stack.ComposeService) bool { return service.Name == name }) {
				return fmt.Sprintf("service %s is not in the stack on this server", name), ""
			}
		}
	}
	return "", ""
}

func (r *Runner) runSteps(ctx context.Context, actor authz.Principal, target *RunTarget, steps []JobStep) string {
	records := make([]RunStep, 0, len(steps))
	for _, step := range steps {
		records = append(records, RunStep{
			RunTargetID:     target.ID,
			Position:        step.Position,
			Type:            step.Type,
			Operation:       step.Operation,
			Services:        step.Services,
			Arguments:       step.Arguments,
			RunAfterFailure: step.RunAfterFailure,
			State:           TargetPending,
		})
	}
	if err := r.db.Create(&records).Error; err != nil {
		r.logger.Error("failed to record scheduled job steps", zap.Uint("target_id", target.ID), zap.Error(err))
		return "the run's steps could not be recorded"
	}

	failure := ""
	for i, step := range steps {
		record := &records[i]
		if ctx.Err() != nil {
			return "Berth stopped during the run"
		}
		if failure != "" && !step.RunAfterFailure {
			r.recordStep(record, TargetSkipped, "an earlier step failed")
			continue
		}
		now := time.Now()
		record.StartedAt = &now
		r.recordStep(record, TargetRunning, "")
		if reason := r.runStep(ctx, actor, target, step, record); reason != "" {
			r.recordStep(record, TargetFailed, reason)
			if failure == "" {
				failure = reason
			}
			continue
		}
		r.recordStep(record, TargetSucceeded, "")
	}
	return failure
}

func (r *Runner) runStep(ctx context.Context, actor authz.Principal, target *RunTarget, step JobStep, record *RunStep) string {
	serverID, stackName := target.ServerID, target.StackName
	switch step.Type {
	case StepWaitHealthy:
		return r.waitUntilSettled(ctx, actor, stackName, serverID, step)
	case StepCompose:
		return r.describeOperationError(step.Operation, serverID, r.runOperation(ctx, actor, serverID, stackName, operations.OperationRequest{
			Command:  step.Operation,
			Options:  step.Arguments,
			Services: step.Services,
		}, record))
	case StepCommand:
		started := time.Now()
		limit := time.Duration(step.TimeoutSeconds) * time.Second
		commandCtx, cancel := context.WithTimeout(ctx, limit+time.Minute)
		defer cancel()
		err := r.runOperation(commandCtx, actor, serverID, stackName, operations.OperationRequest{
			Command:        "exec",
			Services:       step.Services,
			Options:        step.Arguments,
			TimeoutSeconds: step.TimeoutSeconds,
		}, record)
		if err == nil {
			return ""
		}
		if ctx.Err() == nil && time.Since(started) >= limit {
			record.ExitCode = nil
			return fmt.Sprintf("command did not finish within %d seconds and was stopped; it may still be running in the container", step.TimeoutSeconds)
		}
		return r.describeOperationError("command", serverID, err)
	case StepBackup:
		return r.describeOperationError("backup", serverID, r.runOperation(ctx, actor, serverID, stackName, operations.OperationRequest{Command: "create-backup"}, record))
	default:
		return r.describeOperationError(step.Type, serverID, r.runOperation(ctx, actor, serverID, stackName, operations.OperationRequest{Command: step.Type}, record))
	}
}

func (r *Runner) runOperation(ctx context.Context, actor authz.Principal, serverID uint, stackName string, req operations.OperationRequest, record *RunStep) error {
	logID, err := r.operations.RunOperation(ctx, actor, serverID, stackName, req)
	if logID == 0 {
		return err
	}
	record.OperationLogID = &logID
	var exitCode *int
	if readErr := r.db.Model(&operationlogs.OperationLog{}).Select("exit_code").Where("id = ?", logID).Scan(&exitCode).Error; readErr != nil {
		r.logger.Warn("failed to read scheduled job operation exit code", zap.Uint("operation_log_id", logID), zap.Error(readErr))
	}
	record.ExitCode = exitCode
	return err
}

func (r *Runner) describeOperationError(command string, serverID uint, err error) string {
	var rejected *operations.OperationRejectedError
	switch {
	case err == nil:
		return ""
	case errors.As(err, &rejected):
		return fmt.Sprintf("%s was refused: %s", command, rejected.Reason)
	case errors.Is(err, operations.ErrOperationFailed), errors.Is(err, operations.ErrOperationIncomplete):
		return fmt.Sprintf("%s: %s", command, err.Error())
	case errors.Is(err, backups.ErrBackupsNotEnabled):
		return "backup: backups are not enabled for this server"
	default:
		r.logger.Warn("scheduled job operation failed", zap.String("command", command), zap.Uint("server_id", serverID), zap.Error(err))
		return fmt.Sprintf("%s could not be run on the server", command)
	}
}

func (r *Runner) waitUntilSettled(ctx context.Context, actor authz.Principal, stackName string, serverID uint, step JobStep) string {
	deadline := time.Now().Add(time.Duration(step.TimeoutSeconds) * time.Second)
	watch := newSettleWatch(time.Duration(step.SettleSeconds)*time.Second, step.Services)
	for {
		waiting := "stack details could not be read"
		details, err := r.stacks.GetStackDetails(ctx, actor, serverID, stackName)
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
			return fmt.Sprintf("not settled within %d seconds: %s", step.TimeoutSeconds, waiting)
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
	if err := r.db.Model(target).Updates(map[string]any{"state": state, "reason": reason}).Error; err != nil {
		r.logger.Error("failed to record scheduled job target", zap.Uint("target_id", target.ID), zap.Error(err))
	}
}

func (r *Runner) recordStep(record *RunStep, state, reason string) {
	record.State = state
	record.Reason = reason
	if state != TargetRunning && state != TargetSkipped {
		now := time.Now()
		record.FinishedAt = &now
	}
	if err := r.db.Model(record).Select("state", "reason", "exit_code", "operation_log_id", "started_at", "finished_at").Updates(record).Error; err != nil {
		r.logger.Error("failed to record scheduled job step", zap.Uint("step_id", record.ID), zap.Error(err))
	}
}
