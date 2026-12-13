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
	containers := 0
	for _, service := range details.Services {
		if len(w.services) > 0 && !slices.Contains(w.services, service.Name) {
			continue
		}
		for _, container := range service.Containers {
			containers++
			waiting, failed := w.assess(container, now)
			if failed != "" {
				return false, failed, ""
			}
			if pending == "" {
				pending = waiting
			}
		}
	}
	if containers == 0 && len(w.services) > 0 {
		return false, "the chosen services have no containers", ""
	}
	if containers == 0 {
		return false, "the stack has no containers", ""
	}
	return pending == "", "", pending
}

func (w *settleWatch) assess(container stack.Container, now time.Time) (pending, failure string) {
	switch container.State {
	case "running":
	case "created", "restarting":
		return fmt.Sprintf("container %s is %s", container.Name, container.State), ""
	default:
		return "", fmt.Sprintf("container %s is %s", container.Name, container.State)
	}

	if container.Health != nil && container.Health.Status != "none" {
		switch container.Health.Status {
		case "healthy":
			return "", ""
		case "unhealthy":
			return "", fmt.Sprintf("container %s is unhealthy", container.Name)
		default:
			return fmt.Sprintf("container %s health is %s", container.Name, container.Health.Status), ""
		}
	}

	if container.Started == "" {
		return fmt.Sprintf("container %s start time is unknown", container.Name), ""
	}
	seen, ok := w.firstSeen[container.Name]
	if !ok || seen.started != container.Started {
		seen = sighting{started: container.Started, at: now}
		w.firstSeen[container.Name] = seen
	}
	if now.Sub(seen.at) < w.period {
		return fmt.Sprintf("container %s has not been running for %s without a restart", container.Name, w.period), ""
	}
	return "", ""
}
