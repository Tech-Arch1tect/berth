package schedules

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestShouldNotifySendsSuccessOnlyForEveryRunJobs(t *testing.T) {
	assert.False(t, shouldNotify(NotifyFailures, RunSucceeded))
	assert.True(t, shouldNotify(NotifyEveryRun, RunSucceeded))
	for _, outcome := range []string{RunFailed, RunPartial, RunUnfinished, RunStopped, RunInterrupted, RunMissed, RunSkipped} {
		assert.True(t, shouldNotify(NotifyFailures, outcome), outcome)
		assert.True(t, shouldNotify(NotifyEveryRun, outcome), outcome)
	}
}

func TestRunMessageNamesTheFailingStepWithoutItsCommand(t *testing.T) {
	finished := time.Date(2026, 12, 13, 3, 4, 0, 0, time.UTC)
	job := Job{Name: "patch core", StackName: "core"}
	job.ID = 4
	run := Run{ID: 9, JobID: 4, Outcome: RunFailed, Reason: "server edge-2 failed", FinishedAt: &finished, Targets: []RunTarget{
		{ServerID: 1, State: TargetSucceeded, Steps: []RunStep{{Type: StepPull, State: TargetSucceeded}}},
		{ServerID: 2, State: TargetFailed, Steps: []RunStep{
			{Type: StepPull, State: TargetSucceeded},
			{Type: StepCommand, Service: "db", Arguments: []string{"pg_dump", "--password=hunter2"}, State: TargetFailed, Reason: "command exited with code 1"},
			{Type: StepCommand, Service: "web", Arguments: []string{"rm", "/tmp/maintenance"}, State: TargetFailed, Reason: "later failure"},
		}},
	}}

	subject, message := runMessage(job, run, "edge-2", "https://berth.example/schedules/4?run=9")

	assert.Equal(t, "Berth: patch core failed", subject)
	assert.Equal(t, "edge-2", message.Server)
	assert.Equal(t, "Command in service db", message.Step)
	assert.Equal(t, "command exited with code 1", message.Reason)
	assert.Equal(t, uint(9), message.RunID)
	assert.Equal(t, &finished, message.FinishedAt)
	assert.NotContains(t, message.Step+message.Reason, "hunter2", "command arguments never leave Berth")
}

func TestRunMessageFallsBackToTheRunReasonWhenNoServerFailed(t *testing.T) {
	run := Run{Outcome: RunMissed, Reason: "the run could not start within two minutes of its scheduled time"}
	_, message := runMessage(Job{Name: "patch core"}, run, "", "")
	assert.Equal(t, run.Reason, message.Reason)
	assert.Empty(t, message.Step)
	assert.Empty(t, message.Server)
}
