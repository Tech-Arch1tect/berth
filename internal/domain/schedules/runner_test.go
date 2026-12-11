package schedules

import (
	"fmt"
	"sync/atomic"
	"testing"
	"time"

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
	require.NoError(t, db.AutoMigrate(&Run{}, &RunTarget{}, &RunStep{}))

	finishedAt := time.Now().Add(-time.Hour)
	leftover := Run{JobID: 1, ScheduledFor: time.Now(), StartedAt: time.Now(), Outcome: RunRunning, Targets: []RunTarget{
		{ServerID: 1, Position: 0, State: TargetSucceeded},
		{ServerID: 2, Position: 1, State: TargetRunning, Steps: []RunStep{
			{Position: 0, Type: StepPull, State: TargetSucceeded},
			{Position: 1, Type: StepUp, State: TargetRunning},
			{Position: 2, Type: StepCommand, State: TargetPending, RunAfterFailure: true},
		}},
		{ServerID: 3, Position: 2, State: TargetPending},
	}}
	finished := Run{JobID: 1, ScheduledFor: time.Now(), StartedAt: time.Now(), FinishedAt: &finishedAt, Outcome: RunFailed, Targets: []RunTarget{
		{ServerID: 1, Position: 0, State: TargetFailed},
		{ServerID: 2, Position: 1, State: TargetPending},
	}}
	require.NoError(t, db.Create(&leftover).Error)
	require.NoError(t, db.Create(&finished).Error)

	runner := NewRunner(db, nil, nil, nil, zap.NewNop())
	runner.Start()
	runner.Stop()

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

func targetStates(targets []RunTarget) []string {
	states := make([]string, 0, len(targets))
	for _, target := range targets {
		states = append(states, target.State)
	}
	return states
}
