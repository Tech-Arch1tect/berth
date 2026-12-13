package app

import (
	"path/filepath"
	"testing"

	"berth/internal/domain/notifications"
	"berth/internal/domain/schedules"
	"berth/internal/pkg/config"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
)

func TestMigrationReplacesScheduleTablesThatStillHaveOneStackPerJob(t *testing.T) {
	cfg := &config.Config{}
	cfg.Database.Driver = "sqlite"
	cfg.Database.DSN = filepath.Join(t.TempDir(), "migration.db")
	cfg.Database.AutoMigrate = true
	models := []any{
		&notifications.Destination{},
		&schedules.Job{}, &schedules.JobTarget{}, &schedules.JobStep{}, &schedules.JobDestination{},
		&schedules.Run{}, &schedules.RunTarget{}, &schedules.RunStep{}, &schedules.RunNotification{},
	}

	db, err := OpenDatabase(cfg, zap.NewNop(), &notifications.Destination{})
	require.NoError(t, err)
	require.NoError(t, db.Create(&notifications.Destination{Name: "ops", Kind: notifications.KindEmail, EmailAddresses: []string{"ops@example.com"}}).Error)
	for _, statement := range []string{
		"CREATE TABLE scheduled_jobs (id integer PRIMARY KEY, name text NOT NULL, stack_name text NOT NULL)",
		"CREATE TABLE scheduled_job_servers (id integer PRIMARY KEY, job_id integer NOT NULL, server_id integer NOT NULL, position integer NOT NULL)",
		"CREATE TABLE scheduled_job_steps (id integer PRIMARY KEY, job_id integer NOT NULL, service text NOT NULL)",
		"CREATE TABLE scheduled_job_runs (id integer PRIMARY KEY, job_id integer NOT NULL)",
		"INSERT INTO scheduled_jobs (id, name, stack_name) VALUES (1, 'patch core', 'core')",
		"INSERT INTO scheduled_job_servers (job_id, server_id, position) VALUES (1, 1, 0)",
		"INSERT INTO scheduled_job_runs (job_id) VALUES (1)",
	} {
		require.NoError(t, db.Exec(statement).Error)
	}

	db, err = OpenDatabase(cfg, zap.NewNop(), models...)
	require.NoError(t, err)
	assert.False(t, db.Migrator().HasTable("scheduled_job_servers"))
	assert.False(t, db.Migrator().HasColumn(&schedules.Job{}, "stack_name"))
	var leftover int64
	require.NoError(t, db.Model(&schedules.Run{}).Count(&leftover).Error)
	assert.Zero(t, leftover, "runs of the old jobs go with them")
	var destinations int64
	require.NoError(t, db.Model(&notifications.Destination{}).Count(&destinations).Error)
	assert.Equal(t, int64(1), destinations, "notification destinations are kept")

	job := schedules.Job{Name: "patch core", CronExpression: "0 3 * * *", Timezone: "UTC", Targets: []schedules.JobTarget{
		{ServerID: 1, StackName: "core", Steps: []schedules.JobStep{{Type: schedules.StepPull}}},
	}}
	require.NoError(t, db.Create(&job).Error)

	db, err = OpenDatabase(cfg, zap.NewNop(), models...)
	require.NoError(t, err)
	var kept int64
	require.NoError(t, db.Model(&schedules.JobStep{}).Count(&kept).Error)
	assert.Equal(t, int64(1), kept, "jobs in the current shape survive a restart")
}
