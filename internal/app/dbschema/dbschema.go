package dbschema

import (
	"berth/internal/domain/auth"
	"berth/internal/domain/auth/tokens"
	"berth/internal/domain/auth/totp"
	"berth/internal/domain/imageupdates"
	"berth/internal/domain/monitoring"
	"berth/internal/domain/notifications"
	"berth/internal/domain/operationlogs"
	"berth/internal/domain/s3buckets"
	"berth/internal/domain/schedules"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/session"
	"berth/internal/domain/vulnscan"
	"berth/seeds"
)

func Models() []any {
	return append(seeds.RBACModels(),
		&server.ServerRegistryCredential{},
		&s3buckets.S3Bucket{},
		&server.AgentAuthority{},
		&operationlogs.OperationLog{}, &operationlogs.OperationLogMessage{},
		&security.SecurityAuditLog{},
		&session.UserSession{},
		&imageupdates.ContainerImageUpdate{},
		&vulnscan.ImageScan{}, &vulnscan.ImageVulnerability{}, &vulnscan.ScanScope{}, &vulnscan.ScanServiceImage{}, &vulnscan.ScanImageFailure{},
		&schedules.Job{}, &schedules.JobTarget{}, &schedules.JobStep{}, &schedules.Run{}, &schedules.RunTarget{}, &schedules.RunStep{},
		&monitoring.Token{},
		&notifications.Destination{}, &schedules.JobDestination{}, &schedules.RunNotification{},
		&totp.TOTPSecret{}, &totp.UsedCode{},
		&auth.PasswordResetToken{}, &auth.EmailVerificationToken{},
		&tokens.RevokedToken{}, &tokens.RefreshToken{}, &tokens.SignInCutoff{},
	)
}
