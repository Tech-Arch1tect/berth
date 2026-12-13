package schedules

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"berth/internal/domain/notifications"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var dbCounter atomic.Int64

func TestStartMarksRunsLeftRunningByAStoppedBerthAsInterrupted(t *testing.T) {
	dsn := fmt.Sprintf("file:schedules_test_%d?mode=memory&cache=shared", dbCounter.Add(1))
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, db.AutoMigrate(&Job{}, &JobDestination{}, &Run{}, &RunTarget{}, &RunStep{}, &RunNotification{}))
	job := Job{Name: "patch core", StackName: "core", CronExpression: "0 3 * * *", Timezone: "UTC", NotifyOn: NotifyFailures,
		Destinations: []JobDestination{{DestinationID: 7}}}
	require.NoError(t, db.Create(&job).Error)

	finishedAt := time.Now().Add(-time.Hour)
	leftover := Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: RunRunning, Targets: []RunTarget{
		{ServerID: 1, Position: 0, State: TargetSucceeded},
		{ServerID: 2, Position: 1, State: TargetRunning, Steps: []RunStep{
			{Position: 0, Type: StepPull, State: TargetSucceeded},
			{Position: 1, Type: StepUp, State: TargetRunning},
			{Position: 2, Type: StepCommand, State: TargetPending, RunAfterFailure: true},
		}},
		{ServerID: 3, Position: 2, State: TargetPending},
	}}
	finished := Run{JobID: job.ID, ScheduledFor: time.Now(), StartedAt: time.Now(), FinishedAt: &finishedAt, Outcome: RunFailed, Targets: []RunTarget{
		{ServerID: 1, Position: 0, State: TargetFailed},
		{ServerID: 2, Position: 1, State: TargetPending},
	}}
	require.NoError(t, db.Create(&leftover).Error)
	require.NoError(t, db.Create(&finished).Error)

	notifier := &recordingNotifier{}
	runner := NewRunner(db, nil, nil, nil, notifier, "https://berth.example/", zap.NewNop())
	runner.Start()
	runner.Stop()

	require.Len(t, notifier.messages, 1, "only the interrupted run is notified, not the run that had already finished")
	assert.Equal(t, []uint{7}, notifier.ids[0])
	assert.Equal(t, RunInterrupted, notifier.messages[0].Outcome)
	assert.Equal(t, leftover.ID, notifier.messages[0].RunID)
	assert.Equal(t, fmt.Sprintf("https://berth.example/schedules/%d?run=%d", job.ID, leftover.ID), notifier.messages[0].URL)
	var recorded []RunNotification
	require.NoError(t, db.Where("run_id = ?", leftover.ID).Find(&recorded).Error)
	require.Len(t, recorded, 1)
	assert.Equal(t, notifications.DeliverySent, recorded[0].State)

	var interrupted Run
	require.NoError(t, db.
		Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		Preload("Targets.Steps", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).
		First(&interrupted, leftover.ID).Error)
	assert.Equal(t, RunInterrupted, interrupted.Outcome)
	assert.NotNil(t, interrupted.FinishedAt)
	assert.Equal(t, []string{TargetSucceeded, TargetNotReached, TargetNotReached}, targetStates(interrupted.Targets))
	steps := interrupted.Targets[1].Steps
	assert.Equal(t, []string{TargetSucceeded, TargetNotReached, TargetNotReached}, []string{steps[0].State, steps[1].State, steps[2].State},
		"clean-up steps of an interrupted run are not run when Berth starts again")

	var untouched Run
	require.NoError(t, db.Preload("Targets", func(tx *gorm.DB) *gorm.DB { return tx.Order("position") }).First(&untouched, finished.ID).Error)
	assert.Equal(t, RunFailed, untouched.Outcome)
	assert.Equal(t, []string{TargetFailed, TargetPending}, targetStates(untouched.Targets))
}

type recordingNotifier struct {
	mu       sync.Mutex
	ids      [][]uint
	subjects []string
	messages []notifications.Message
}

func (n *recordingNotifier) Deliver(_ context.Context, ids []uint, subject string, message notifications.Message) []notifications.Delivery {
	n.mu.Lock()
	defer n.mu.Unlock()
	n.ids = append(n.ids, ids)
	n.subjects = append(n.subjects, subject)
	n.messages = append(n.messages, message)
	deliveries := make([]notifications.Delivery, 0, len(ids))
	for _, id := range ids {
		deliveries = append(deliveries, notifications.Delivery{DestinationID: id, DestinationName: "ops", State: notifications.DeliverySent})
	}
	return deliveries
}

func targetStates(targets []RunTarget) []string {
	states := make([]string, 0, len(targets))
	for _, target := range targets {
		states = append(states, target.State)
	}
	return states
}
