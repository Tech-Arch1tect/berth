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
	job := Job{Name: "patch core"}
	job.ID = 4
	run := Run{ID: 9, JobID: 4, Outcome: RunFailed, Reason: "server edge-2 failed", FinishedAt: &finished, Targets: []RunTarget{
		{ServerID: 1, StackName: "core", State: TargetSucceeded, Steps: []RunStep{{Type: StepPull, State: TargetSucceeded}}},
		{ServerID: 2, StackName: "proxy", State: TargetFailed, Steps: []RunStep{
			{Type: StepPull, State: TargetSucceeded},
			{Type: StepCommand, Services: []string{"db"}, Arguments: []string{"pg_dump", "--password=hunter2"}, State: TargetFailed, Reason: "command exited with code 1"},
			{Type: StepCommand, Services: []string{"web"}, Arguments: []string{"rm", "/tmp/maintenance"}, State: TargetFailed, Reason: "later failure"},
		}},
	}}

	subject, message := runMessage(job, run, "edge-2", "https://berth.example/schedules/4?run=9")

	assert.Equal(t, "Berth: patch core failed", subject)
	assert.Equal(t, "edge-2", message.Server)
	assert.Equal(t, "proxy", message.StackName, "the stack named is the failing target's, not the first target's")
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
	assert.Empty(t, message.StackName)
}

func TestStepLabelNamesTheComposeOperationAndServices(t *testing.T) {
	assert.Equal(t, "docker compose restart (web, db)", stepLabel(RunStep{Type: StepCompose, Operation: "restart", Services: []string{"web", "db"}, Arguments: []string{"-t", "5"}}))
	assert.Equal(t, "docker compose down", stepLabel(RunStep{Type: StepCompose, Operation: "down"}))
}
