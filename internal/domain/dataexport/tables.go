package dataexport

import (
	"context"
	"encoding/json"
	"fmt"
	"reflect"
	"time"

	"berth/internal/domain/apikey"
	"berth/internal/domain/auth"
	"berth/internal/domain/auth/tokens"
	"berth/internal/domain/auth/totp"
	"berth/internal/domain/imageupdates"
	"berth/internal/domain/monitoring"
	"berth/internal/domain/notifications"
	"berth/internal/domain/operationlogs"
	"berth/internal/domain/s3buckets"
	"berth/internal/domain/schedules"
	"berth/internal/domain/server"
	"berth/internal/domain/session"
	"berth/internal/domain/user"
	"berth/internal/domain/vulnscan"

	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

const insertBatchSize = 200

type table struct {
	model     any
	encrypted []string
}

type row map[string]json.RawMessage

type userRole struct {
	UserID uint `gorm:"primaryKey"`
	RoleID uint `gorm:"primaryKey"`
}

func (userRole) TableName() string { return "user_roles" }

var carriedTables = []table{
	{model: &user.User{}},
	{model: &user.Role{}},
	{model: &user.Permission{}},
	{model: &userRole{}},
	{model: &totp.TOTPSecret{}},
	{model: &s3buckets.S3Bucket{}, encrypted: []string{"secret_key"}},
	{model: &server.AgentAuthority{}, encrypted: []string{"key_pem", "client_key_pem"}},
	{model: &server.Server{}, encrypted: []string{"access_token", "backup_password"}},
	{model: &server.ServerRegistryCredential{}, encrypted: []string{"password"}},
	{model: &user.ServerRoleStackPermission{}},
	{model: &apikey.APIKey{}},
	{model: &apikey.APIKeyScope{}},
	{model: &monitoring.Token{}},
	{model: &notifications.Destination{}, encrypted: []string{"webhook_url"}},
	{model: &schedules.Job{}},
	{model: &schedules.JobTarget{}},
	{model: &schedules.JobStep{}},
	{model: &schedules.JobDestination{}},
}

var clearedModels = []any{
	&session.UserSession{}, &tokens.RefreshToken{},
	&auth.PasswordResetToken{}, &auth.EmailVerificationToken{},
	&totp.UsedCode{},
	&operationlogs.OperationLogMessage{}, &operationlogs.OperationLog{},
	&imageupdates.ContainerImageUpdate{},
	&vulnscan.ScanImageFailure{}, &vulnscan.ScanServiceImage{}, &vulnscan.ScanScope{}, &vulnscan.ImageVulnerability{}, &vulnscan.ImageScan{},
	&schedules.RunNotification{}, &schedules.RunStep{}, &schedules.RunTarget{}, &schedules.Run{},
}

func parseSchema(db *gorm.DB, model any) (*schema.Schema, error) {
	statement := &gorm.Statement{DB: db}
	if err := statement.Parse(model); err != nil {
		return nil, err
	}
	return statement.Schema, nil
}

func (t table) read(tx *gorm.DB, sch *schema.Schema, decrypt func(string) (string, error)) ([]row, error) {
	ctx := tx.Statement.Context
	records := reflect.New(reflect.SliceOf(sch.ModelType))
	if err := tx.Unscoped().Find(records.Interface()).Error; err != nil {
		return nil, err
	}

	rows := make([]row, records.Elem().Len())
	for i := range rows {
		record := records.Elem().Index(i)
		convert := decrypt
		if isDeleted(ctx, sch, record) {
			convert = func(string) (string, error) { return "", nil }
		}
		if err := t.convertCredentials(ctx, sch, record, convert); err != nil {
			return nil, err
		}
		rows[i] = make(row, len(sch.DBNames))
		for _, column := range sch.DBNames {
			value, err := json.Marshal(sch.FieldsByDBName[column].ReflectValueOf(ctx, record).Interface())
			if err != nil {
				return nil, fmt.Errorf("column %s: %w", column, err)
			}
			rows[i][column] = value
		}
	}
	return rows, nil
}

func (t table) write(tx *gorm.DB, sch *schema.Schema, rows []row, encrypt func(string) (string, error)) (int, error) {
	ctx := tx.Statement.Context
	live := 0
	values := make([]map[string]any, len(rows))
	for i, stored := range rows {
		record := reflect.New(sch.ModelType).Elem()
		for column, value := range stored {
			if err := json.Unmarshal(value, sch.FieldsByDBName[column].ReflectValueOf(ctx, record).Addr().Interface()); err != nil {
				return 0, fmt.Errorf("column %s: %w", column, err)
			}
		}
		if err := t.convertCredentials(ctx, sch, record, encrypt); err != nil {
			return 0, err
		}
		if job, ok := record.Addr().Interface().(*schedules.Job); ok {
			pauseMovedJob(job)
		}
		if !isDeleted(ctx, sch, record) {
			live++
		}
		values[i] = make(map[string]any, len(stored))
		for column := range stored {
			values[i][column], _ = sch.FieldsByDBName[column].ValueOf(ctx, record)
		}
	}
	for start := 0; start < len(values); start += insertBatchSize {
		batch := values[start:min(start+insertBatchSize, len(values))]
		if err := tx.Table(sch.Table).Create(batch).Error; err != nil {
			return 0, err
		}
	}
	return live, nil
}

func (t table) convertCredentials(ctx context.Context, sch *schema.Schema, record reflect.Value, convert func(string) (string, error)) error {
	for _, column := range t.encrypted {
		field := sch.FieldsByDBName[column].ReflectValueOf(ctx, record)
		converted, err := convert(field.String())
		if err != nil {
			return fmt.Errorf("column %s: %w", column, err)
		}
		field.SetString(converted)
	}
	return nil
}

func isDeleted(ctx context.Context, sch *schema.Schema, record reflect.Value) bool {
	field, ok := sch.FieldsByDBName["deleted_at"]
	if !ok {
		return false
	}
	_, unset := field.ValueOf(ctx, record)
	return !unset
}

func pauseMovedJob(job *schedules.Job) {
	job.NextRunAt = nil
	if job.PausedAt == nil {
		now := time.Now()
		job.PausedAt, job.PausedByUserID, job.PausedReason = &now, nil, "it arrived with a data import"
	}
}
