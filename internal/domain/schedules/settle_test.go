package schedules

import (
	"testing"
	"time"

	"berth/internal/domain/stack"

	"github.com/stretchr/testify/assert"
)

func stackWith(containers ...stack.Container) *stack.StackDetails {
	return &stack.StackDetails{Services: []stack.ComposeService{{Name: "web", Containers: containers}}}
}

func withHealth(status string) *stack.HealthStatus {
	return &stack.HealthStatus{Status: status}
}

func TestSettleWatchJudgesHealthcheckedContainersByTheirStatus(t *testing.T) {
	now := time.Now()
	cases := []struct {
		name          string
		container     stack.Container
		settled       bool
		failure       string
		pendingPrefix string
	}{
		{"healthy", stack.Container{Name: "a", State: "running", Health: withHealth("healthy")}, true, "", ""},
		{"unhealthy", stack.Container{Name: "a", State: "running", Health: withHealth("unhealthy")}, false, "container a is unhealthy", ""},
		{"starting", stack.Container{Name: "a", State: "running", Health: withHealth("starting")}, false, "", "container a health is starting"},
		{"exited", stack.Container{Name: "a", State: "exited"}, false, "container a is exited", ""},
		{"dead", stack.Container{Name: "a", State: "dead"}, false, "container a is dead", ""},
		{"restarting", stack.Container{Name: "a", State: "restarting"}, false, "", "container a is restarting"},
		{"start time unknown", stack.Container{Name: "a", State: "running"}, false, "", "container a start time is unknown"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			settled, failure, pending := newSettleWatch(0, nil).observe(stackWith(tc.container), now)
			assert.Equal(t, tc.settled, settled)
			assert.Equal(t, tc.failure, failure)
			assert.Equal(t, tc.pendingPrefix, pending)
		})
	}
}

func TestSettleWatchFailsAStackWithoutContainers(t *testing.T) {
	settled, failure, _ := newSettleWatch(0, nil).observe(&stack.StackDetails{Services: []stack.ComposeService{{Name: "web"}}}, time.Now())
	assert.False(t, settled)
	assert.Equal(t, "the stack has no containers", failure)
}

func TestSettleWatchJudgesOnlyTheChosenServices(t *testing.T) {
	details := &stack.StackDetails{Services: []stack.ComposeService{
		{Name: "web", Containers: []stack.Container{{Name: "web-1", State: "running", Health: withHealth("healthy")}}},
		{Name: "worker", Containers: []stack.Container{{Name: "worker-1", State: "exited"}}},
		{Name: "cache"},
	}}

	settled, failure, _ := newSettleWatch(0, []string{"web"}).observe(details, time.Now())
	assert.True(t, settled, "a stopped service outside the chosen ones does not fail the wait")
	assert.Empty(t, failure)

	_, failure, _ = newSettleWatch(0, []string{"web", "worker"}).observe(details, time.Now())
	assert.Equal(t, "container worker-1 is exited", failure)

	_, failure, _ = newSettleWatch(0, []string{"cache"}).observe(details, time.Now())
	assert.Equal(t, "the chosen services have no containers", failure)
}

func TestSettleWatchNeedsEveryContainerToPass(t *testing.T) {
	details := stackWith(
		stack.Container{Name: "a", State: "running", Health: withHealth("healthy")},
		stack.Container{Name: "b", State: "running", Health: withHealth("starting")},
	)
	settled, failure, pending := newSettleWatch(0, nil).observe(details, time.Now())
	assert.False(t, settled)
	assert.Empty(t, failure)
	assert.Equal(t, "container b health is starting", pending)
}

func TestSettleWatchRestartsTheSettlingPeriodWhenAContainerRestarts(t *testing.T) {
	watch := newSettleWatch(10*time.Second, nil)
	start := time.Now()
	first := stackWith(stack.Container{Name: "a", State: "running", Started: "2026-12-10T03:00:00Z"})
	restarted := stackWith(stack.Container{Name: "a", State: "running", Started: "2026-12-10T03:00:09Z"})

	settled, _, pending := watch.observe(first, start)
	assert.False(t, settled)
	assert.Equal(t, "container a has not been running for 10s without a restart", pending)

	settled, _, _ = watch.observe(restarted, start.Add(10*time.Second))
	assert.False(t, settled, "a changed start time begins a new settling period")

	settled, _, _ = watch.observe(restarted, start.Add(19*time.Second))
	assert.False(t, settled)

	settled, failure, _ := watch.observe(restarted, start.Add(20*time.Second))
	assert.True(t, settled)
	assert.Empty(t, failure)
}
