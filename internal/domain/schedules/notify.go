package schedules

import (
	"context"
	"fmt"
	"strings"
	"time"

	"berth/internal/domain/notifications"
	"berth/internal/domain/server"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

const notificationTimeout = 30 * time.Second

func shouldNotify(notifyOn, outcome string) bool {
	return outcome != RunSucceeded || notifyOn == NotifyEveryRun
}

func (r *Runner) notifyRun(runID uint) {
	r.notifying.Go(func() {
		ctx, cancel := context.WithTimeout(context.Background(), notificationTimeout)
		defer cancel()
		if err := r.sendRunNotifications(ctx, runID); err != nil {
			r.logger.Error("failed to send scheduled job run notifications", zap.Uint("run_id", runID), zap.Error(err))
		}
	})
}

func (r *Runner) notifyPaused(job Job, reason string) {
	ids := job.destinationIDs()
	if len(ids) == 0 {
		return
	}
	r.notifying.Go(func() {
		ctx, cancel := context.WithTimeout(context.Background(), notificationTimeout)
		defer cancel()
		message := notifications.Message{
			Event:   notifications.EventJobPaused,
			JobID:   job.ID,
			JobName: job.Name,
			Reason:  reason,
			URL:     r.link(job.ID, 0),
		}
		for _, delivery := range r.notifier.Deliver(ctx, ids, fmt.Sprintf("Berth: %s paused itself", job.Name), message) {
			if delivery.State != notifications.DeliverySent {
				r.logger.Warn("scheduled job pause notification failed", zap.Uint("job_id", job.ID), zap.String("destination", delivery.DestinationName), zap.String("reason", delivery.Reason))
			}
		}
	})
}

func (r *Runner) sendRunNotifications(ctx context.Context, runID uint) error {
	var run Run
	if err := r.db.WithContext(ctx).
		Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Preload("Targets.Steps", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		First(&run, runID).Error; err != nil {
		return err
	}
	var job Job
	if err := r.db.WithContext(ctx).Unscoped().
		Preload("Destinations", func(tx *gorm.DB) *gorm.DB { return tx.Order("id") }).
		First(&job, run.JobID).Error; err != nil {
		return err
	}
	ids := job.destinationIDs()
	if len(ids) == 0 || !shouldNotify(job.NotifyOn, run.Outcome) {
		return nil
	}
	serverName := ""
	if target := failingTarget(run); target != nil {
		var found server.Server
		if err := r.db.WithContext(ctx).Unscoped().Select("name").First(&found, target.ServerID).Error; err == nil {
			serverName = found.Name
		}
	}
	subject, message := runMessage(job, run, serverName, r.link(job.ID, run.ID))
	deliveries := r.notifier.Deliver(ctx, ids, subject, message)
	if len(deliveries) == 0 {
		return nil
	}
	now := time.Now()
	records := make([]RunNotification, 0, len(deliveries))
	for _, delivery := range deliveries {
		records = append(records, RunNotification{
			RunID:           run.ID,
			DestinationID:   delivery.DestinationID,
			DestinationName: delivery.DestinationName,
			State:           delivery.State,
			Reason:          delivery.Reason,
			SentAt:          now,
		})
	}
	return r.db.WithContext(ctx).Create(&records).Error
}

func (r *Runner) link(jobID, runID uint) string {
	if r.appURL == "" {
		return ""
	}
	if runID == 0 {
		return fmt.Sprintf("%s/schedules/%d", r.appURL, jobID)
	}
	return fmt.Sprintf("%s/schedules/%d?run=%d", r.appURL, jobID, runID)
}

func failingTarget(run Run) *RunTarget {
	for i := range run.Targets {
		if run.Targets[i].State == TargetFailed || run.Targets[i].State == TargetSkipped {
			return &run.Targets[i]
		}
	}
	return nil
}

func runMessage(job Job, run Run, serverName, url string) (string, notifications.Message) {
	message := notifications.Message{
		Event:        notifications.EventRunFinished,
		JobID:        job.ID,
		JobName:      job.Name,
		RunID:        run.ID,
		Outcome:      run.Outcome,
		Reason:       run.Reason,
		Server:       serverName,
		ScheduledFor: &run.ScheduledFor,
		StartedAt:    &run.StartedAt,
		FinishedAt:   run.FinishedAt,
		URL:          url,
	}
	if target := failingTarget(run); target != nil {
		message.StackName = target.StackName
		if target.Reason != "" {
			message.Reason = target.Reason
		}
		for _, step := range target.Steps {
			if step.State != TargetFailed {
				continue
			}
			message.Step = stepLabel(step)
			if step.Reason != "" {
				message.Reason = step.Reason
			}
			break
		}
	}
	return fmt.Sprintf("Berth: %s %s", job.Name, run.Outcome), message
}

func stepLabel(step RunStep) string {
	switch step.Type {
	case StepPull:
		return "Pull images"
	case StepUp:
		return "Recreate containers (up)"
	case StepBackup:
		return "Back up the stack"
	case StepCompose:
		label := "docker compose " + step.Operation
		if len(step.Services) > 0 {
			label += " (" + strings.Join(step.Services, ", ") + ")"
		}
		return label
	case StepWaitHealthy:
		return "Wait until healthy"
	case StepCommand:
		return "Command in service " + strings.Join(step.Services, ", ")
	default:
		return step.Type
	}
}
