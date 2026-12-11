package schedules

import (
	"context"
	"fmt"
	"sort"
	"time"
)

type JobStatus struct {
	Name      string        `json:"name"`
	Stack     string        `json:"stack"`
	Servers   []string      `json:"servers"`
	Paused    bool          `json:"paused"`
	NextRunAt *time.Time    `json:"next_run_at"`
	LastRun   *JobRunStatus `json:"last_run"`
}

type JobRunStatus struct {
	Outcome      string     `json:"outcome"`
	ScheduledFor time.Time  `json:"scheduled_for"`
	FinishedAt   *time.Time `json:"finished_at"`
}

func (s *Service) Statuses(ctx context.Context) ([]JobStatus, error) {
	var jobs []Job
	if err := s.jobsQuery(ctx).Find(&jobs).Error; err != nil {
		return nil, fmt.Errorf("failed to read scheduled jobs: %w", err)
	}
	var serverIDs []uint
	for _, job := range jobs {
		for _, target := range job.Servers {
			serverIDs = append(serverIDs, target.ServerID)
		}
	}
	serverNames, err := s.serverNames(ctx, serverIDs)
	if err != nil {
		return nil, err
	}
	var lastRuns []Run
	latest := s.db.WithContext(ctx).Model(&Run{}).Select("MAX(id)").Group("job_id")
	if err := s.db.WithContext(ctx).Where("id IN (?)", latest).Find(&lastRuns).Error; err != nil {
		return nil, fmt.Errorf("failed to read the last scheduled job runs: %w", err)
	}
	lastRunByJob := make(map[uint]Run, len(lastRuns))
	for _, run := range lastRuns {
		lastRunByJob[run.JobID] = run
	}

	statuses := make([]JobStatus, 0, len(jobs))
	for _, job := range jobs {
		status := JobStatus{
			Name:    job.Name,
			Stack:   job.StackName,
			Servers: make([]string, 0, len(job.Servers)),
			Paused:  job.PausedAt != nil,
		}
		for _, target := range job.Servers {
			status.Servers = append(status.Servers, serverNames[target.ServerID])
		}
		if !status.Paused {
			status.NextRunAt = job.NextRunAt
		}
		if run, ok := lastRunByJob[job.ID]; ok {
			status.LastRun = &JobRunStatus{Outcome: run.Outcome, ScheduledFor: run.ScheduledFor, FinishedAt: run.FinishedAt}
		}
		statuses = append(statuses, status)
	}
	sort.SliceStable(statuses, func(i, j int) bool { return statuses[i].Name < statuses[j].Name })
	return statuses, nil
}
