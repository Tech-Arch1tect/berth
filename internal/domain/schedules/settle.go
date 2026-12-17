package schedules

import (
	"fmt"
	"slices"
	"time"

	"berth/internal/domain/stack"
)

type settleWatch struct {
	period    time.Duration
	services  []string
	firstSeen map[string]sighting
}

type sighting struct {
	started string
	at      time.Time
}

func newSettleWatch(period time.Duration, services []string) *settleWatch {
	return &settleWatch{period: period, services: services, firstSeen: map[string]sighting{}}
}

func (w *settleWatch) observe(details *stack.StackDetails, now time.Time) (settled bool, failure, pending string) {
	judged := 0
	for _, service := range details.Services {
		if len(w.services) > 0 && !slices.Contains(w.services, service.Name) {
			continue
		}
		if len(w.services) == 0 && service.Optional {
			continue
		}
		judged++
		waiting, failed := w.assess(service, now)
		if failed != "" {
			return false, failed, ""
		}
		if pending == "" {
			pending = waiting
		}
	}
	if judged == 0 && len(w.services) > 0 {
		return false, "none of the chosen services is in the stack", ""
	}
	if judged == 0 {
		return false, "the stack has no services", ""
	}
	return pending == "", "", pending
}

func (w *settleWatch) assess(service stack.ComposeService, now time.Time) (pending, failure string) {
	switch service.State {
	case "completed":
		return "", ""
	case "starting":
		return fmt.Sprintf("service %s is starting", service.Name), ""
	case "running":
		for _, container := range service.Containers {
			if waiting := w.settling(container, now); waiting != "" {
				return waiting, ""
			}
		}
		return "", ""
	case "unhealthy":
		return "", fmt.Sprintf("service %s is failing its health check", service.Name)
	case "partial":
		return "", fmt.Sprintf("service %s has containers that are not running", service.Name)
	case "stopped":
		return "", fmt.Sprintf("service %s is stopped", service.Name)
	case "failed":
		return "", fmt.Sprintf("service %s did not complete successfully", service.Name)
	case "missing":
		return "", fmt.Sprintf("service %s has no containers", service.Name)
	default:
		return "", fmt.Sprintf("service %s reports the unknown state %q", service.Name, service.State)
	}
}

func (w *settleWatch) settling(container stack.Container, now time.Time) string {
	if container.Health != nil && container.Health.Status != "none" {
		return ""
	}
	if container.Started == "" {
		return fmt.Sprintf("container %s start time is unknown", container.Name)
	}
	seen, ok := w.firstSeen[container.Name]
	if !ok || seen.started != container.Started {
		seen = sighting{started: container.Started, at: now}
		w.firstSeen[container.Name] = seen
	}
	if now.Sub(seen.at) < w.period {
		return fmt.Sprintf("container %s has not been running for %s without a restart", container.Name, w.period)
	}
	return ""
}
