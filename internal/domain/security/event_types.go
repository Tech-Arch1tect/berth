package security

const (
	EventAuthLoginSuccess           = "auth.login.success"
	EventAuthLoginFailure           = "auth.login.failure"
	EventAuthLogout                 = "auth.logout"
	EventAuthPasswordResetRequested = "auth.password_reset.requested"
	EventAuthPasswordResetCompleted = "auth.password_reset.completed"
	EventAuthEmailVerified          = "auth.email.verified"
	EventAuthSessionRevoked         = "auth.session.revoked"
	EventAuthSessionsRevokedAll     = "auth.sessions.revoked_all"
)

const (
	EventTOTPEnabled             = "totp.enabled"
	EventTOTPDisabled            = "totp.disabled"
	EventTOTPVerificationSuccess = "totp.verification.success"
	EventTOTPVerificationFailure = "totp.verification.failure"
	EventTOTPSetupInitiated      = "totp.setup.initiated"
)

const (
	EventUserCreated         = "user.created"
	EventUserDeleted         = "user.deleted"
	EventUserPasswordChanged = "user.password.changed"
	EventUserEmailChanged    = "user.email.changed"
	EventUserRoleAssigned    = "user.role.assigned"
	EventUserRoleRevoked     = "user.role.revoked"
)

const (
	EventRoleCreated       = "rbac.role.created"
	EventRoleUpdated       = "rbac.role.updated"
	EventRoleDeleted       = "rbac.role.deleted"
	EventPermissionAdded   = "rbac.permission.added"
	EventPermissionRemoved = "rbac.permission.removed"
)

const (
	EventServerCreated                  = "server.created"
	EventServerUpdated                  = "server.updated"
	EventServerDeleted                  = "server.deleted"
	EventServerAccessTokenRegenerated   = "server.access_token.regenerated"
	EventServerAgentCertificateIssued   = "server.agent_certificate.issued"
	EventAgentClientCertificateReissued = "agent_authority.client_certificate.reissued"
	EventAgentAuthorityRotated          = "agent_authority.rotated"
	EventServerBackupPasswordChanged    = "server.backup_password.changed"
	EventServerBackupStorageChanged     = "server.backup_storage.changed"
	EventServerConnectionTestSuccess    = "server.connection.test_success"
	EventServerConnectionTestFailure    = "server.connection.test_failure"
)

const (
	EventAPITokenIssued    = "api.token.issued"
	EventAPITokenRefreshed = "api.token.refreshed"
	EventAPITokenRevoked   = "api.token.revoked"
	EventAPIAuthFailed     = "api.auth.failed"
)

const (
	EventAPIKeyCreated          = "apikey.created"
	EventAPIKeyRevoked          = "apikey.revoked"
	EventAPIKeyScopeAdded       = "apikey.scope.added"
	EventAPIKeyScopeRemoved     = "apikey.scope.removed"
	EventAPIKeyValidationFailed = "apikey.validation.failed"
)

const (
	EventStackCreated              = "stack.created"
	EventStackDeleted              = "stack.deleted"
	EventStackSecretsViewed        = "stack.secrets.viewed"
	EventStackSecretSet            = "stack.secret.set"
	EventStackSecretGenerated      = "stack.secret.generated"
	EventStackSecretDeleted        = "stack.secret.deleted"
	EventStackComposeGrantsUpdated = "stack.compose_grants.updated"
	EventScheduledJobCreated       = "scheduled_job.created"
	EventScheduledJobUpdated       = "scheduled_job.updated"
	EventScheduledJobDeleted       = "scheduled_job.deleted"
	EventScheduledJobPaused        = "scheduled_job.paused"
	EventScheduledJobResumed       = "scheduled_job.resumed"
	EventScheduledJobRunStarted    = "scheduled_job.run_started"
)

const (
	EventDockerPruneExecuted   = "docker.prune.executed"
	EventDockerResourceDeleted = "docker.resource.deleted"
)

const (
	EventAuthorizationDenied = "authorization.denied"
)

const (
	EventFileUploaded   = "file.uploaded"
	EventFileDownloaded = "file.downloaded"
	EventFileDeleted    = "file.deleted"
	EventFileRenamed    = "file.renamed"
)

const (
	EventBackupCreateRequested  = "backup.create.requested"
	EventBackupCreated          = "backup.created"
	EventBackupCreateFailed     = "backup.create.failed"
	EventBackupRestoreRequested = "backup.restore.requested"
	EventBackupRestored         = "backup.restored"
	EventBackupRestoreFailed    = "backup.restore.failed"
	EventBackupDeleted          = "backup.deleted"
	EventBackupFileDownloaded   = "backup.file_downloaded"
	EventBackupIndexRebuilt     = "backup.index_rebuilt"
	EventBackupStorageDeleteAll = "backup.storage.delete_all"
	EventBackupStorageAbandoned = "backup.storage.abandoned"
	EventS3BucketCreated        = "s3_bucket.created"
	EventS3BucketUpdated        = "s3_bucket.updated"
	EventS3BucketDeleted        = "s3_bucket.deleted"
)

const (
	EventMonitoringTokenCreated = "monitoring_token.created"
	EventMonitoringTokenRevoked = "monitoring_token.revoked"
)

const (
	EventNotificationDestinationCreated = "notification_destination.created"
	EventNotificationDestinationUpdated = "notification_destination.updated"
	EventNotificationDestinationDeleted = "notification_destination.deleted"
	EventNotificationDestinationTested  = "notification_destination.tested"
)

const (
	EventDataExported = "data.exported"
	EventDataImported = "data.imported"
)

const (
	EventRegistryCredentialCreated = "registry_credential_created"
	EventRegistryCredentialUpdated = "registry_credential_updated"
	EventRegistryCredentialDeleted = "registry_credential_deleted"
)

func GetEventCategory(eventType string) string {
	switch eventType {
	case EventAuthLoginSuccess, EventAuthLoginFailure, EventAuthLogout,
		EventAuthPasswordResetRequested, EventAuthPasswordResetCompleted,
		EventAuthEmailVerified,
		EventAuthSessionRevoked, EventAuthSessionsRevokedAll:
		return "auth"

	case EventTOTPEnabled, EventTOTPDisabled, EventTOTPVerificationSuccess,
		EventTOTPVerificationFailure, EventTOTPSetupInitiated:
		return "auth"

	case EventUserCreated, EventUserDeleted, EventUserPasswordChanged,
		EventUserEmailChanged, EventUserRoleAssigned, EventUserRoleRevoked:
		return "user_mgmt"

	case EventRoleCreated, EventRoleUpdated, EventRoleDeleted,
		EventPermissionAdded, EventPermissionRemoved:
		return "rbac"

	case EventServerCreated, EventServerUpdated, EventServerDeleted,
		EventServerAccessTokenRegenerated, EventServerBackupPasswordChanged, EventServerBackupStorageChanged,
		EventServerAgentCertificateIssued, EventAgentClientCertificateReissued,
		EventAgentAuthorityRotated,
		EventServerConnectionTestSuccess, EventServerConnectionTestFailure:
		return "server"

	case EventAPITokenIssued, EventAPITokenRefreshed, EventAPITokenRevoked,
		EventAPIAuthFailed:
		return "api"

	case EventAPIKeyCreated, EventAPIKeyRevoked, EventAPIKeyScopeAdded,
		EventAPIKeyScopeRemoved, EventAPIKeyValidationFailed:
		return "apikey"

	case EventStackCreated, EventStackDeleted, EventStackSecretsViewed,
		EventStackSecretSet, EventStackSecretGenerated, EventStackSecretDeleted,
		EventStackComposeGrantsUpdated,
		EventScheduledJobCreated, EventScheduledJobUpdated, EventScheduledJobDeleted,
		EventScheduledJobPaused, EventScheduledJobResumed, EventScheduledJobRunStarted:
		return "stack"

	case EventDockerPruneExecuted, EventDockerResourceDeleted:
		return "docker"

	case EventAuthorizationDenied:
		return "authorization"

	case EventFileUploaded, EventFileDownloaded, EventFileDeleted, EventFileRenamed:
		return "file"

	case EventBackupCreateRequested, EventBackupCreated, EventBackupCreateFailed,
		EventBackupRestoreRequested, EventBackupRestored, EventBackupRestoreFailed,
		EventBackupDeleted, EventBackupFileDownloaded, EventBackupIndexRebuilt, EventBackupStorageDeleteAll, EventBackupStorageAbandoned,
		EventS3BucketCreated, EventS3BucketUpdated, EventS3BucketDeleted:
		return "backup"

	case EventRegistryCredentialCreated, EventRegistryCredentialUpdated, EventRegistryCredentialDeleted:
		return CategoryRegistry

	case EventMonitoringTokenCreated, EventMonitoringTokenRevoked:
		return "monitoring"

	case EventNotificationDestinationCreated, EventNotificationDestinationUpdated,
		EventNotificationDestinationDeleted, EventNotificationDestinationTested:
		return "notification"

	case EventDataExported, EventDataImported:
		return "migration"

	default:
		return "unknown"
	}
}

func GetEventSeverity(eventType string) string {
	switch eventType {

	case EventUserDeleted, EventRoleDeleted, EventServerDeleted,
		EventServerAccessTokenRegenerated, EventServerAgentCertificateIssued,
		EventAgentAuthorityRotated,
		EventDataExported, EventDataImported,
		EventAPIKeyRevoked, EventStackDeleted, EventDockerPruneExecuted:
		return "critical"

	case EventAuthLoginFailure, EventTOTPVerificationFailure, EventAPIAuthFailed,
		EventUserCreated, EventUserRoleAssigned, EventUserRoleRevoked,
		EventRoleCreated, EventRoleUpdated, EventPermissionAdded, EventPermissionRemoved,
		EventServerCreated, EventServerUpdated, EventServerBackupPasswordChanged, EventServerBackupStorageChanged,
		EventAgentClientCertificateReissued,
		EventTOTPEnabled, EventTOTPDisabled,
		EventAPIKeyCreated, EventAPIKeyScopeAdded, EventAPIKeyScopeRemoved,
		EventStackCreated, EventStackSecretsViewed, EventDockerResourceDeleted,
		EventStackSecretSet, EventStackSecretGenerated, EventStackSecretDeleted,
		EventStackComposeGrantsUpdated,
		EventScheduledJobCreated, EventScheduledJobUpdated,
		EventAuthorizationDenied:
		return "high"

	case EventBackupRestoreRequested, EventBackupRestored, EventBackupRestoreFailed,
		EventBackupDeleted, EventBackupIndexRebuilt, EventBackupStorageDeleteAll, EventBackupStorageAbandoned,
		EventS3BucketCreated, EventS3BucketUpdated, EventS3BucketDeleted,
		EventMonitoringTokenCreated, EventMonitoringTokenRevoked,
		EventNotificationDestinationCreated, EventNotificationDestinationUpdated, EventNotificationDestinationDeleted:
		return "high"

	case EventAuthPasswordResetRequested, EventAuthPasswordResetCompleted,
		EventUserPasswordChanged, EventUserEmailChanged,
		EventServerConnectionTestFailure, EventFileDeleted, EventFileRenamed,
		EventAPIKeyValidationFailed,
		EventRegistryCredentialCreated, EventRegistryCredentialUpdated, EventRegistryCredentialDeleted:
		return "medium"

	case EventAuthLoginSuccess, EventAuthLogout, EventAuthEmailVerified,
		EventAuthSessionRevoked, EventAuthSessionsRevokedAll,
		EventTOTPVerificationSuccess, EventTOTPSetupInitiated,
		EventAPITokenIssued, EventAPITokenRefreshed, EventAPITokenRevoked,
		EventServerConnectionTestSuccess,
		EventFileUploaded, EventFileDownloaded,
		EventBackupCreateRequested, EventBackupCreated, EventBackupCreateFailed,
		EventBackupFileDownloaded:
		return "low"

	default:
		return "medium"
	}
}
