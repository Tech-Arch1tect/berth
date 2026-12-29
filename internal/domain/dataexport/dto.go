package dataexport

import "errors"

const minExportPasswordLength = 12

var (
	ErrExportPasswordRequired = errors.New("Password is required")
	ErrExportPasswordTooShort = errors.New("Password must be at least 12 characters long")

	ErrUnreadableFile         = errors.New("The password is wrong or the file is damaged")
	ErrFileWithoutCredentials = errors.New("This file was made by an older Berth and holds no passwords or access tokens. Update that Berth and export again")
	ErrUnknownFileVersion     = errors.New("This file was made by a different version of Berth. Run the same version on both sides and export again")
	ErrNoAdministrator        = errors.New("The file has no administrator who could sign in")
	ErrUnsupportedDatabase    = errors.New("Importing is only supported when Berth uses SQLite")
)

var importRefusals = []error{ErrUnreadableFile, ErrFileWithoutCredentials, ErrUnknownFileVersion, ErrNoAdministrator, ErrUnsupportedDatabase}

type ExportRequest struct {
	Password string `json:"password"`
}

func (r *ExportRequest) Validate() error {
	if r.Password == "" {
		return ErrExportPasswordRequired
	}
	if len(r.Password) < minExportPasswordLength {
		return ErrExportPasswordTooShort
	}
	return nil
}

type ImportData struct {
	Summary ImportSummary `json:"summary"`
}

type ImportSummary struct {
	UsersImported                    int `json:"users_imported"`
	RolesImported                    int `json:"roles_imported"`
	PermissionsImported              int `json:"permissions_imported"`
	TOTPSecretsImported              int `json:"totp_secrets_imported"`
	ServersImported                  int `json:"servers_imported"`
	RegistryCredentialsImported      int `json:"registry_credentials_imported"`
	S3BucketsImported                int `json:"s3_buckets_imported"`
	APIKeysImported                  int `json:"api_keys_imported"`
	MonitoringTokensImported         int `json:"monitoring_tokens_imported"`
	NotificationDestinationsImported int `json:"notification_destinations_imported"`
	ScheduledJobsImported            int `json:"scheduled_jobs_imported"`
}
