package schedules

import (
	"testing"
	"time"

	"berth/internal/domain/stack"

	"github.com/stretchr/testify/assert"
)

func stackWith(services ...stack.ComposeService) *stack.StackDetails {
	return &stack.StackDetails{Services: services}
}

func service(name, state string, containers ...stack.Container) stack.ComposeService {
	return stack.ComposeService{Name: name, State: state, Containers: containers}
}

func healthy(name string) stack.Container {
	return stack.Container{Name: name, State: "running", Health: &stack.HealthStatus{Status: "healthy"}}
}

func TestSettleWatchJudgesEachServiceByItsState(t *testing.T) {
	cases := []struct {
		state   string
		settled bool
		failure string
		pending string
	}{
		{"running", true, "", ""},
		{"completed", true, "", ""},
		{"starting", false, "", "service web is starting"},
		{"unhealthy", false, "service web is failing its health check", ""},
		{"partial", false, "service web has containers that are not running", ""},
		{"stopped", false, "service web is stopped", ""},
		{"failed", false, "service web did not complete successfully", ""},
		{"missing", false, "service web has no containers", ""},
		{"", false, `service web reports the unknown state ""`, ""},
		{"degraded", false, `service web reports the unknown state "degraded"`, ""},
	}
	for _, tc := range cases {
		t.Run(tc.state, func(t *testing.T) {
			settled, failure, pending := newSettleWatch(0, nil).observe(stackWith(service("web", tc.state, healthy("web-1"))), time.Now())
			assert.Equal(t, tc.settled, settled)
			assert.Equal(t, tc.failure, failure)
			assert.Equal(t, tc.pending, pending)
		})
	}
}

func TestSettleWatchAcceptsACompletedInitServiceBesideARunningApp(t *testing.T) {
	details := stackWith(
		service("migrate", "completed", stack.Container{Name: "migrate-1", State: "exited"}),
		service("web", "running", healthy("web-1")),
	)
	settled, failure, _ := newSettleWatch(0, nil).observe(details, time.Now())
	assert.True(t, settled)
	assert.Empty(t, failure)
}

func TestSettleWatchSkipsOptionalServicesUnlessChosen(t *testing.T) {
	debug := service("debug", "stopped")
	debug.Optional = true
	details := stackWith(service("web", "running", healthy("web-1")), debug)

	settled, failure, _ := newSettleWatch(0, nil).observe(details, time.Now())
	assert.True(t, settled)
	assert.Empty(t, failure)

	_, failure, _ = newSettleWatch(0, []string{"debug"}).observe(details, time.Now())
	assert.Equal(t, "service debug is stopped", failure)
}

func TestSettleWatchJudgesOnlyTheChosenServices(t *testing.T) {
	details := stackWith(
		service("web", "running", healthy("web-1")),
		service("worker", "stopped", stack.Container{Name: "worker-1", State: "exited"}),
	)

	settled, failure, _ := newSettleWatch(0, []string{"web"}).observe(details, time.Now())
	assert.True(t, settled, "a stopped service outside the chosen ones does not fail the wait")
	assert.Empty(t, failure)

	_, failure, _ = newSettleWatch(0, []string{"web", "worker"}).observe(details, time.Now())
	assert.Equal(t, "service worker is stopped", failure)

	_, failure, _ = newSettleWatch(0, []string{"cache"}).observe(details, time.Now())
	assert.Equal(t, "none of the chosen services is in the stack", failure)
}

func TestSettleWatchFailsAStackWithoutServices(t *testing.T) {
	_, failure, _ := newSettleWatch(0, nil).observe(&stack.StackDetails{}, time.Now())
	assert.Equal(t, "the stack has no services", failure)
}

func TestSettleWatchWaitsForAnUnknownStartTime(t *testing.T) {
	details := stackWith(service("web", "running", stack.Container{Name: "a", State: "running"}))
	settled, _, pending := newSettleWatch(0, nil).observe(details, time.Now())
	assert.False(t, settled)
	assert.Equal(t, "container a start time is unknown", pending)
}

func TestSettleWatchRestartsTheSettlingPeriodWhenAContainerRestarts(t *testing.T) {
	watch := newSettleWatch(10*time.Second, nil)
	start := time.Now()
	first := stackWith(service("web", "running", stack.Container{Name: "a", State: "running", Started: "2026-12-10T03:00:00Z"}))
	restarted := stackWith(service("web", "running", stack.Container{Name: "a", State: "running", Started: "2026-12-10T03:00:09Z"}))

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

func TestSettleWatchDoesNotWaitOutTheSettlingPeriodForAHealthyContainer(t *testing.T) {
	details := stackWith(service("web", "running", stack.Container{Name: "a", State: "running", Started: "2026-12-10T03:00:00Z", Health: &stack.HealthStatus{Status: "healthy"}}))
	settled, _, _ := newSettleWatch(time.Hour, nil).observe(details, time.Now())
	assert.True(t, settled)
}
