package monitoring

import (
	"context"
	"sort"
	"sync"
	"time"

	"berth/internal/domain/authz"
	"berth/internal/domain/server"
	"berth/internal/domain/stack"
)

const (
	collectionInterval = 60 * time.Second
	agentTimeout       = 5 * time.Second
)

var everyStack = authz.NewScopeSet(nil, nil, nil, false, true)

type serverLister interface {
	ListServers() ([]server.ServerInfo, error)
}

type stackLister interface {
	ListStacksForServer(ctx context.Context, serverID uint, scope authz.ScopeSet) ([]stack.Stack, error)
}

type collector struct {
	servers serverLister
	stacks  stackLister

	mu     sync.Mutex
	cached ServerSection
}

func (c *collector) snapshot() (ServerSection, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if !c.cached.CollectedAt.IsZero() && time.Since(c.cached.CollectedAt) < collectionInterval {
		return c.cached, nil
	}

	servers, err := c.servers.ListServers()
	if err != nil {
		return ServerSection{}, err
	}
	statuses := make([]ServerStatus, len(servers))
	var wg sync.WaitGroup
	for i, srv := range servers {
		if !srv.IsActive {
			statuses[i] = ServerStatus{Name: srv.Name, State: ServerInactive}
			continue
		}
		wg.Go(func() { statuses[i] = c.collectServer(srv) })
	}
	wg.Wait()
	sort.SliceStable(statuses, func(i, j int) bool { return statuses[i].Name < statuses[j].Name })

	c.cached = ServerSection{CollectedAt: time.Now(), Servers: statuses}
	return c.cached, nil
}

func (c *collector) collectServer(srv server.ServerInfo) ServerStatus {
	ctx, cancel := context.WithTimeout(context.Background(), agentTimeout)
	defer cancel()
	stacks, err := c.stacks.ListStacksForServer(ctx, srv.ID, everyStack)
	if err != nil {
		return ServerStatus{Name: srv.Name, State: ServerUnreachable}
	}
	status := ServerStatus{Name: srv.Name, State: ServerReachable, Stacks: make([]StackStatus, 0, len(stacks))}
	for _, st := range stacks {
		status.Stacks = append(status.Stacks, StackStatus{Name: st.Name, Status: st.Status, Healthy: st.IsHealthy})
	}
	sort.SliceStable(status.Stacks, func(i, j int) bool { return status.Stacks[i].Name < status.Stacks[j].Name })
	return status
}
