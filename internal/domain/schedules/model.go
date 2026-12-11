package schedules

import (
	"time"

	"berth/internal/platform/db"
)

const (
	RunRunning     = "running"
	RunSucceeded   = "succeeded"
	RunPartial     = "partial"
	RunFailed      = "failed"
	RunUnfinished  = "unfinished"
	RunStopped     = "stopped"
	RunInterrupted = "interrupted"
	RunMissed      = "missed"
	RunSkipped     = "skipped"
)

const (
	TargetPending    = "pending"
	TargetRunning    = "running"
	TargetSucceeded  = "succeeded"
	TargetFailed     = "failed"
	TargetSkipped    = "skipped"
	TargetNotReached = "not_reached"
)

type Job struct {
	db.BaseModel
	OwnerUserID    uint        `gorm:"not null;index"`
	Name           string      `gorm:"not null"`
	StackName      string      `gorm:"not null"`
	CronExpression string      `gorm:"not null"`
	Timezone       string      `gorm:"not null"`
	WindowEnd      string      `gorm:"not null;default:''"`
	SettleSeconds  int         `gorm:"not null"`
	TimeoutSeconds int         `gorm:"not null"`
	PausedAt       *time.Time  `gorm:""`
	PausedByUserID *uint       `gorm:""`
	NextRunAt      *time.Time  `gorm:"index"`
	Servers        []JobServer `gorm:"foreignKey:JobID"`
}

func (Job) TableName() string {
	return "scheduled_jobs"
}

type JobServer struct {
	ID       uint `gorm:"primarykey"`
	JobID    uint `gorm:"not null;index"`
	ServerID uint `gorm:"not null"`
	Position int  `gorm:"not null"`
}

func (JobServer) TableName() string {
	return "scheduled_job_servers"
}

type Run struct {
	ID                uint        `gorm:"primarykey"`
	JobID             uint        `gorm:"not null;index"`
	ScheduledFor      time.Time   `gorm:"not null"`
	StartedAt         time.Time   `gorm:"not null"`
	FinishedAt        *time.Time  `gorm:""`
	Outcome           string      `gorm:"not null;index"`
	Reason            string      `gorm:"type:text"`
	TriggeredByUserID *uint       `gorm:""`
	Targets           []RunTarget `gorm:"foreignKey:RunID"`
}

func (Run) TableName() string {
	return "scheduled_job_runs"
}

type RunTarget struct {
	ID                 uint   `gorm:"primarykey"`
	RunID              uint   `gorm:"not null;index"`
	ServerID           uint   `gorm:"not null"`
	Position           int    `gorm:"not null"`
	State              string `gorm:"not null"`
	Reason             string `gorm:"type:text"`
	PullOperationLogID *uint  `gorm:""`
	UpOperationLogID   *uint  `gorm:""`
}

func (RunTarget) TableName() string {
	return "scheduled_job_run_targets"
}
