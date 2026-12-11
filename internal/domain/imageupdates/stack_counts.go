package imageupdates

import (
	"context"
	"fmt"
	"sort"
)

type StackUpdateCount struct {
	Server     string `json:"server"`
	Stack      string `json:"stack"`
	Containers int    `json:"containers"`
}

func (s *Service) StackUpdateCounts(ctx context.Context) ([]StackUpdateCount, error) {
	var counts []StackUpdateCount
	err := s.db.WithContext(ctx).Model(&ContainerImageUpdate{}).
		Select("servers.name AS server, container_image_updates.stack_name AS stack, COUNT(*) AS containers").
		Joins("JOIN servers ON servers.id = container_image_updates.server_id AND servers.deleted_at IS NULL").
		Where("container_image_updates.update_available = ?", true).
		Group("servers.name, container_image_updates.stack_name").
		Scan(&counts).Error
	if err != nil {
		return nil, fmt.Errorf("failed to count image updates: %w", err)
	}
	sort.SliceStable(counts, func(i, j int) bool {
		if counts[i].Server != counts[j].Server {
			return counts[i].Server < counts[j].Server
		}
		return counts[i].Stack < counts[j].Stack
	})
	if counts == nil {
		counts = []StackUpdateCount{}
	}
	return counts, nil
}
