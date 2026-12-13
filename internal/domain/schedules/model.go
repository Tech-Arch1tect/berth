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
	OwnerUserID    uint             `gorm:"not null;index"`
	Name           string           `gorm:"not null"`
	CronExpression string           `gorm:"not null"`
	Timezone       string           `gorm:"not null"`
	WindowEnd      string           `gorm:"not null;default:''"`
	PausedAt       *time.Time       `gorm:""`
	PausedByUserID *uint            `gorm:""`
	PausedReason   string           `gorm:"not null;default:''"`
	NextRunAt      *time.Time       `gorm:"index"`
	NotifyOn       string           `gorm:"not null;default:'failures'"`
	Targets        []JobTarget      `gorm:"foreignKey:JobID"`
	Destinations   []JobDestination `gorm:"foreignKey:JobID"`
}

func (Job) ReplacedSchema() (string, []string) {
	return "scheduled_job_servers", []string{
		"scheduled_job_run_notifications",
		"scheduled_job_run_steps",
		"scheduled_job_run_targets",
		"scheduled_job_runs",
		"scheduled_job_steps",
		"scheduled_job_servers",
		"scheduled_job_notification_destinations",
		"scheduled_jobs",
	}
}

const (
	NotifyFailures = "failures"
	NotifyEveryRun = "every_run"
)

type JobDestination struct {
	ID            uint `gorm:"primarykey"`
	JobID         uint `gorm:"not null;index"`
	DestinationID uint `gorm:"not null;index"`
}

func (JobDestination) TableName() string {
	return "scheduled_job_notification_destinations"
}

func (j Job) destinationIDs() []uint {
	ids := make([]uint, 0, len(j.Destinations))
	for _, destination := range j.Destinations {
		ids = append(ids, destination.DestinationID)
	}
	return ids
}

func (Job) TableName() string {
	return "scheduled_jobs"
}

type JobTarget struct {
	ID                uint      `gorm:"primarykey"`
	JobID             uint      `gorm:"not null;index"`
	Position          int       `gorm:"not null"`
	ServerID          uint      `gorm:"not null"`
	StackName         string    `gorm:"not null"`
	ContinueOnFailure bool      `gorm:"not null;default:false"`
	Steps             []JobStep `gorm:"foreignKey:TargetID"`
}

func (JobTarget) TableName() string {
	return "scheduled_job_targets"
}

const (
	StepPull        = "pull"
	StepUp          = "up"
	StepCompose     = "compose"
	StepBackup      = "backup"
	StepCommand     = "command"
	StepWaitHealthy = "wait_healthy"
)

type JobStep struct {
	ID              uint     `gorm:"primarykey"`
	TargetID        uint     `gorm:"not null;index"`
	Position        int      `gorm:"not null"`
	Type            string   `gorm:"not null"`
	Operation       string   `gorm:"not null;default:''"`
	Services        []string `gorm:"serializer:json;type:text"`
	Arguments       []string `gorm:"serializer:json;type:text"`
	TimeoutSeconds  int      `gorm:"not null;default:0"`
	SettleSeconds   int      `gorm:"not null;default:0"`
	RunAfterFailure bool     `gorm:"not null;default:false"`
}

func (JobStep) TableName() string {
	return "scheduled_job_steps"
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
	ID        uint      `gorm:"primarykey"`
	RunID     uint      `gorm:"not null;index"`
	ServerID  uint      `gorm:"not null"`
	StackName string    `gorm:"not null"`
	Position  int       `gorm:"not null"`
	State     string    `gorm:"not null"`
	Reason    string    `gorm:"type:text"`
	Steps     []RunStep `gorm:"foreignKey:RunTargetID"`
}

func (RunTarget) TableName() string {
	return "scheduled_job_run_targets"
}

type RunStep struct {
	ID              uint       `gorm:"primarykey"`
	RunTargetID     uint       `gorm:"not null;index"`
	Position        int        `gorm:"not null"`
	Type            string     `gorm:"not null"`
	Operation       string     `gorm:"not null;default:''"`
	Services        []string   `gorm:"serializer:json;type:text"`
	Arguments       []string   `gorm:"serializer:json;type:text"`
	RunAfterFailure bool       `gorm:"not null;default:false"`
	State           string     `gorm:"not null"`
	Reason          string     `gorm:"type:text"`
	ExitCode        *int       `gorm:""`
	OperationLogID  *uint      `gorm:""`
	StartedAt       *time.Time `gorm:""`
	FinishedAt      *time.Time `gorm:""`
}

func (RunStep) TableName() string {
	return "scheduled_job_run_steps"
}

type RunNotification struct {
	ID              uint      `gorm:"primarykey"`
	RunID           uint      `gorm:"not null;index"`
	DestinationID   uint      `gorm:"not null"`
	DestinationName string    `gorm:"not null"`
	State           string    `gorm:"not null"`
	Reason          string    `gorm:"type:text"`
	SentAt          time.Time `gorm:"not null"`
}

func (RunNotification) TableName() string {
	return "scheduled_job_run_notifications"
}
