package routes

import (
	"berth/internal/domain/operationlogs"
	"berth/internal/domain/operations"
	"net/http"

	"berth/internal/domain/apikey"
	"berth/internal/domain/auth"
	"berth/internal/domain/backups"
	"berth/internal/domain/composegrants"
	"berth/internal/domain/dataexport"
	"berth/internal/domain/files"
	"berth/internal/domain/imageupdates"
	"berth/internal/domain/logs"
	"berth/internal/domain/maintenance"
	"berth/internal/domain/monitoring"
	"berth/internal/domain/notifications"
	"berth/internal/domain/rbac"
	"berth/internal/domain/registry"
	"berth/internal/domain/s3buckets"
	"berth/internal/domain/schedules"
	"berth/internal/domain/secrets"
	"berth/internal/domain/security"
	"berth/internal/domain/server"
	"berth/internal/domain/session"
	"berth/internal/domain/stack"
	"berth/internal/domain/user"
	"berth/internal/domain/version"
	"berth/internal/domain/vulnscan"
	"berth/internal/domain/websocket"
	"berth/internal/pkg/config"
	"berth/internal/pkg/response"

	"berth/internal/pkg/apidocs"

	"github.com/labstack/echo/v4"
)

func RegisterOpenAPIEndpoints(e *echo.Echo, apiDoc *apidocs.OpenAPI, cfg *config.Config) {
	if apiDoc == nil || !cfg.Custom.OpenAPIEnabled {
		return
	}

	e.GET("/openapi.json", apiDoc.JSONHandler())
	e.GET("/openapi.yaml", apiDoc.YAMLHandler())
	e.GET("/docs", apiDoc.SwaggerUIHandler("/openapi.json"))
}

func RegisterAPIDocs(apiDoc *apidocs.OpenAPI) {
	if apiDoc == nil {
		return
	}

	apiDoc.Document("POST", "/api/v1/auth/login").
		Tags("auth").
		Summary("Login with username and password").
		Description("Authenticates a user with username and password. The 200 response is one of two shapes: AuthLoginData (full access and refresh tokens, plus user info) when login completes immediately, or AuthTOTPRequiredData (totp_required=true with a temporary token) when TOTP is enabled and the caller must complete /auth/totp/verify next. Clients should branch on the totp_required field. On full success the response also sets a `berth_refresh` cookie (HttpOnly, Secure, SameSite=Strict, Path=/api/v1/auth) carrying the refresh token for browser clients; mobile/CLI clients can keep using the body-returned `refresh_token`.").
		Body(auth.AuthLoginRequest{}, "Login credentials").
		ResponseOneOf(http.StatusOK, "Login outcome: full tokens or a TOTP challenge",
			response.Response[auth.AuthLoginData]{},
			response.Response[auth.AuthTOTPRequiredData]{},
		).
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Invalid credentials").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Email not verified").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/refresh").
		Tags("auth").
		Summary("Refresh access token").
		Description("Exchanges a valid refresh token for new access and refresh tokens. Implements token rotation - the old refresh token is invalidated. The refresh token may be supplied either in the request body's `refresh_token` field (mobile/CLI) or via the `berth_refresh` cookie (browser); when both are present the body wins. The rotated refresh token is written back to the `berth_refresh` cookie so browser clients stay current after rotation.").
		Body(auth.AuthRefreshRequest{}, "Refresh token (optional - may be supplied via berth_refresh cookie instead)").
		Response(http.StatusOK, response.Response[auth.AuthRefreshData]{}, "New access and refresh tokens").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Invalid or expired refresh token").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Token refresh failed").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/totp/verify").
		Tags("auth").
		Summary("Verify TOTP code to complete login").
		Description("Completes the login flow when TOTP is enabled. Requires the temporary token from /auth/login and a valid TOTP code from the authenticator app. On success the response also sets a `berth_refresh` cookie (HttpOnly, Secure, SameSite=Strict, Path=/api/v1/auth) carrying the refresh token for browser clients.").
		Body(auth.AuthTOTPVerifyRequest{}, "TOTP verification code").
		Response(http.StatusOK, response.Response[auth.AuthLoginData]{}, "TOTP verified - returns access and refresh tokens").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Invalid or expired token, or invalid TOTP code").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Token generation failed").
		Security("bearerAuth").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/logout").
		Tags("auth").
		Summary("Logout and revoke tokens").
		Description("Revokes the access token (from the `Authorization` header) and the refresh token, effectively logging the user out. The refresh token may be supplied either in the request body's `refresh_token` field (mobile/CLI) or via the `berth_refresh` cookie (browser); when both are present the body wins. The `berth_refresh` cookie is always cleared on the response.").
		Body(auth.AuthLogoutRequest{}, "Refresh token to revoke (optional - may be supplied via berth_refresh cookie instead)").
		Response(http.StatusOK, response.Response[auth.AuthLogoutData]{}, "Logout successful").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to revoke tokens").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/password-reset").
		Tags("auth").
		Summary("Request a password reset email").
		Description("Sends a password reset email to the supplied address if an account exists. Always returns 200 with a generic message to prevent account enumeration.").
		Body(auth.AuthPasswordResetRequest{}, "Email address to send the reset link to").
		Response(http.StatusOK, response.Response[auth.AuthMessageData]{}, "Generic acknowledgement (regardless of account existence)").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Password reset is disabled").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to send password reset email").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/password-reset/confirm").
		Tags("auth").
		Summary("Complete a password reset").
		Description("Resets the user's password using a token previously emailed to them. The token is single-use; subsequent submissions return an error.").
		Body(auth.AuthPasswordResetConfirmRequest{}, "Reset token plus new password and confirmation").
		Response(http.StatusOK, response.Response[auth.AuthMessageData]{}, "Password reset successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request, invalid/expired/used token, or weak password").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Password reset is disabled").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Password reset failed").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/verify-email").
		Tags("auth").
		Summary("Verify an email address").
		Description("Marks the email address associated with the supplied token as verified. The token is single-use.").
		Body(auth.AuthVerifyEmailRequest{}, "Email verification token").
		Response(http.StatusOK, response.Response[auth.AuthMessageData]{}, "Email verified successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request, or invalid/expired/used token").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Email verification is disabled").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Email verification failed").
		Build()

	apiDoc.Document("POST", "/api/v1/auth/resend-verification").
		Tags("auth").
		Summary("Request a new email verification link").
		Description("Sends a fresh verification email if an account with the supplied address exists and is unverified. Always returns 200 with a generic message to prevent account enumeration.").
		Body(auth.AuthResendVerificationRequest{}, "Email address to send the verification link to").
		Response(http.StatusOK, response.Response[auth.AuthMessageData]{}, "Generic acknowledgement (regardless of account state)").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request format").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Email verification is disabled").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to send verification email").
		Build()

	apiDoc.Document("GET", "/api/v1/sessions").
		Tags("sessions").
		Summary("List user sessions").
		Description("Returns all active sessions for the authenticated user.").
		Response(http.StatusOK, response.Response[session.GetSessionsData]{}, "List of active sessions").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to retrieve sessions").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Session service not available").
		Security("bearerAuth", "session").
		Build()

	// Version
	apiDoc.Document("GET", "/api/v1/version").
		Tags("system").
		Summary("Get application version").
		Description("Returns the current version of the Berth application.").
		Response(http.StatusOK, response.Response[version.VersionData]{}, "Application version").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Registry Credentials
	apiDoc.Document("GET", "/api/v1/servers/{serverid}/registries").
		Tags("registries").
		Summary("List registry credentials").
		Description("Returns all registry credentials for a server. Requires registries.manage permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[registry.ListCredentialsData]{}, "List of registry credentials").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/registries/{id}").
		Tags("registries").
		Summary("Get registry credential").
		Description("Returns a specific registry credential by ID. Requires registries.manage permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("id", "Credential ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[registry.GetCredentialData]{}, "Registry credential details").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Credential not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/registries").
		Tags("registries").
		Summary("Create registry credential").
		Description("Creates a new registry credential for a server. Requires registries.manage permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Body(registry.CreateCredentialRequest{}, "Registry credential details").
		Response(http.StatusCreated, response.Response[registry.GetCredentialData]{}, "Created registry credential").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/servers/{serverid}/registries/{id}").
		Tags("registries").
		Summary("Update registry credential").
		Description("Updates an existing registry credential. Requires registries.manage permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("id", "Credential ID").TypeInt().Required().
		Body(registry.UpdateCredentialRequest{}, "Updated registry credential details").
		Response(http.StatusOK, response.Response[registry.GetCredentialData]{}, "Updated registry credential").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Credential not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/servers/{serverid}/registries/{id}").
		Tags("registries").
		Summary("Delete registry credential").
		Description("Deletes a registry credential. Requires registries.manage permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("id", "Credential ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[registry.DeleteCredentialMessageData]{}, "Credential deleted successfully").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Credential not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers").
		Tags("servers").
		Summary("List accessible servers").
		Description("Returns all servers the authenticated user has permission to access").
		Response(http.StatusOK, response.Response[server.ListServersData]{}, "List of servers").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API key lacks required scope").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}").
		Tags("servers").
		Summary("Get server").
		Description("Returns the server with the given id when the authenticated user has permission to access it").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[server.GetServerData]{}, "Server details").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/statistics").
		Tags("servers").
		Summary("Get server statistics").
		Description("Returns stack statistics for a specific server").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[server.ServerStatisticsData]{}, "Server statistics").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Stacks
	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks").
		Tags("stacks").
		Summary("List server stacks").
		Description("Returns all stacks on a server that the authenticated user has permission to access").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[stack.ListStacksData]{}, "List of stacks").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}").
		Tags("stacks").
		Summary("Get stack details").
		Description("Returns detailed information about a specific stack including services and containers").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackDetails]{}, "Stack details").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/permissions").
		Tags("stacks").
		Summary("Check stack permissions").
		Description("Returns the list of permissions the authenticated user has for a specific stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackPermissionsData]{}, "User permissions for the stack").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/networks").
		Tags("stacks").
		Summary("Get stack networks").
		Description("Returns network information for a specific stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackNetworksData]{}, "Stack networks").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/volumes").
		Tags("stacks").
		Summary("Get stack volumes").
		Description("Returns volume information for a specific stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackVolumesData]{}, "Stack volumes").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/environment").
		Tags("stacks").
		Summary("Get stack environment variables").
		Description("Returns environment variables for all services in a stack. Use unmask=true to see sensitive values.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("unmask", "Set to true to unmask sensitive values").Optional().
		Response(http.StatusOK, response.Response[stack.StackEnvironmentData]{}, "Stack environment variables").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/images").
		Tags("stacks").
		Summary("Get container image details").
		Description("Returns detailed image information for all containers in a stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackImagesData]{}, "Container image details").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/stats").
		Tags("stacks").
		Summary("Get stack statistics").
		Description("Returns resource usage statistics for all containers in a stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.StackStats]{}, "Stack statistics").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Compose Editor
	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/compose").
		Tags("compose").
		Summary("Get compose configuration").
		Description("Returns the parsed Docker Compose configuration for a stack. Requires files.read permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[stack.RawComposeConfig]{}, "Compose configuration").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PATCH", "/api/v1/servers/{serverid}/stacks/{stackname}/compose").
		Tags("compose").
		Summary("Update compose configuration").
		Description("Updates the Docker Compose configuration with the specified changes. Supports preview mode to see changes without applying. The answer holds the whole file, so this requires both files.read and files.write.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(stack.UpdateComposeRequest{}, "Changes to apply to the compose file").
		Response(http.StatusOK, response.Response[stack.UpdateComposeResponse]{}, "Update result with original and modified YAML").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request body").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The change cannot be applied or the resulting compose file is invalid; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Operations
	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/operations").
		Tags("operations").
		Summary("Start a stack operation").
		Description("Starts a Docker Compose operation against the specified stack and returns its operation ID. The exec command is refused with 400: commands in containers run through the terminal or a scheduled job.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(operations.OperationRequest{}, "Operation command and options").
		Response(http.StatusOK, response.Response[operations.OperationStartData]{}, "Operation started").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request body").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// WebSocket streams. Generally these are included for visibility.
	apiDoc.Document("GET", "/ws/api/servers/{serverid}/stacks/{stackname}/events").
		Tags("websocket").
		Summary("Per-stack status event stream (WebSocket)").
		Description("Upgrades to a WebSocket and pushes container_status and stack_status events for the named stack. The URL is the subscription: the stream is one-directional and any client data frame closes the connection. Authenticate with an Authorization Bearer header or the Bearer WebSocket subprotocol.").
		WebSocket().
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		ResponseOneOf(http.StatusSwitchingProtocols, "WebSocket stream of ContainerStatusEvent and StackStatusEvent messages", websocket.ContainerStatusEvent{}, websocket.StackStatusEvent{}).
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Security("bearerAuth", "apiKey").
		Build()

	apiDoc.Document("GET", "/ws/api/servers/{serverid}/stacks/{stackname}/terminal").
		Tags("websocket").
		Summary("Interactive container terminal (WebSocket)").
		Description("Upgrades to a bidirectional WebSocket proxied to a terminal session in one of the stack's containers. The client sends TerminalStartMessage to open a session, then TerminalInputMessage, TerminalResizeMessage and TerminalCloseMessage; the server pushes TerminalSuccessMessage, TerminalOutputMessage, TerminalCloseMessage and TerminalErrorMessage. A terminal_start naming a stack other than the URL's is refused. Authenticate with an Authorization Bearer header or the Bearer WebSocket subprotocol.").
		WebSocket().
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		ResponseOneOf(http.StatusSwitchingProtocols, "WebSocket terminal session frames (both directions)",
			websocket.TerminalStartMessage{}, websocket.TerminalInputMessage{}, websocket.TerminalResizeMessage{},
			websocket.TerminalCloseMessage{}, websocket.TerminalOutputMessage{}, websocket.TerminalSuccessMessage{},
			websocket.TerminalErrorMessage{}).
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusBadGateway, response.ErrorResponseBody{}, "Agent terminal unreachable").
		Security("bearerAuth", "apiKey").
		Build()

	apiDoc.Document("GET", "/ws/api/servers/{serverid}/stacks/{stackname}/operations/{operationId}").
		Tags("websocket").
		Summary("Operation output stream (WebSocket)").
		Description("Upgrades to a WebSocket and pushes the named operation's output as StreamMessage frames (stdout, stderr, progress, complete, error). Requires the same permission that starting the operation required. The stream is one-directional and any client data frame closes the connection. Authenticate with an Authorization Bearer header or the Bearer WebSocket subprotocol.").
		WebSocket().
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("operationId", "Operation ID returned by the start-operation endpoint").Required().
		Response(http.StatusSwitchingProtocols, operations.StreamMessage{}, "WebSocket stream of StreamMessage frames").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Operation not found on this server and stack").
		Security("bearerAuth", "apiKey").
		Build()

	// Vulnerability Scanning
	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/vulnscan").
		Tags("vulnscan").
		Summary("Start vulnerability scan").
		Description("Starts a vulnerability scan for a stack. Requires stacks.read permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(vulnscan.StartScanRequest{}, "Optional list of services to scan").
		Response(http.StatusOK, response.Response[vulnscan.StartScanData]{}, "Scan started").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request, or the agent rejected the scan with its reason").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/vulnscan").
		Tags("vulnscan").
		Summary("Get latest scan for stack").
		Description("Returns the most recent vulnerability scan and summary for a stack. Requires stacks.read permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[vulnscan.GetLatestScanData]{}, "Latest scan with summary").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "No scans found for stack").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/vulnscan/history").
		Tags("vulnscan").
		Summary("Get scan history for stack").
		Description("Returns one page of a stack's vulnerability scans with summaries, newest first. Requires stacks.read permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("page", "Page number").TypeInt().Default(1).Min(1).
		QueryParam("page_size", "Number of scans per page").TypeInt().Default(25).Min(1).Max(100).
		Response(http.StatusOK, response.Response[vulnscan.GetScansHistoryData]{}, "Scan history with summaries").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/vulnscan/trend").
		Tags("vulnscan").
		Summary("Get scan trend for stack").
		Description("Returns vulnerability trend data for a stack. Requires stacks.read permission.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("limit", "Maximum number of scans to include (default 10, max 50)").TypeInt().
		Response(http.StatusOK, response.Response[vulnscan.GetScanTrendData]{}, "Scan trend data").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/vulnscan/{scanid}").
		Tags("vulnscan").
		Summary("Get scan by ID").
		Description("Returns a specific vulnerability scan with all vulnerabilities. Requires stacks.read permission for the scanned stack.").
		PathParam("scanid", "Scan ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[vulnscan.GetScanData]{}, "Scan details with vulnerabilities").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Scan not found").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/vulnscan/{scanid}/summary").
		Tags("vulnscan").
		Summary("Get scan summary").
		Description("Returns vulnerability counts by severity for a scan. Requires stacks.read permission for the scanned stack.").
		PathParam("scanid", "Scan ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[vulnscan.GetScanSummaryData]{}, "Vulnerability summary").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Scan not found").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/vulnscan/compare/{baseScanId}/{compareScanId}").
		Tags("vulnscan").
		Summary("Compare two scans").
		Description("Compares two vulnerability scans and returns new, fixed, and unchanged vulnerabilities. Both scans must be from the same stack. Requires stacks.read permission.").
		PathParam("baseScanId", "Base scan ID").TypeInt().Required().
		PathParam("compareScanId", "Comparison scan ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[vulnscan.CompareScanData]{}, "Scan comparison").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid scan ID").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Scan not found").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Logs
	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/logs").
		Tags("logs").
		Summary("Get stack logs").
		Description("Returns logs for all containers in a stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("tail", "Number of log lines to return").TypeInt().Default(100).Optional().
		QueryParam("since", "Only return logs since this timestamp (RFC3339 format)").Optional().
		QueryParam("timestamps", "Include timestamps in log output").TypeBool().Default(true).Optional().
		Response(http.StatusOK, response.Response[logs.LogsData]{}, "Stack logs").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server or stack not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose files cannot be used; the message gives the reason").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/containers/{containerName}/logs").
		Tags("logs").
		Summary("Get container logs").
		Description("Returns logs for a specific container in a stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("containerName", "Container name").Required().
		QueryParam("tail", "Number of log lines to return").TypeInt().Default(100).Optional().
		QueryParam("since", "Only return logs since this timestamp (RFC3339 format)").Optional().
		QueryParam("timestamps", "Include timestamps in log output").TypeBool().Default(true).Optional().
		Response(http.StatusOK, response.Response[logs.LogsData]{}, "Container logs").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Container name is required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found, or the container is not part of this stack").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Image Updates
	apiDoc.Document("GET", "/api/v1/image-updates").
		Tags("image-updates").
		Summary("List available image updates").
		Description("Returns all container images with available updates across servers the user can access").
		Response(http.StatusOK, response.Response[imageupdates.ImageUpdatesData]{}, "List of available image updates").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API key lacks required scope").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/image-updates").
		Tags("image-updates").
		Summary("List server image updates").
		Description("Returns the checked container images of a server. updates holds those with an available update or a failed check, up_to_date the others. checks_enabled and skipped_registries say what is not checked at all").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[imageupdates.ImageUpdatesData]{}, "List of server image updates").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Access denied").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Maintenance
	apiDoc.Document("GET", "/api/v1/servers/{serverid}/maintenance/permissions").
		Tags("maintenance").
		Summary("Check maintenance permissions").
		Description("Returns the user's read and write permissions for Docker maintenance operations on the server").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[maintenance.PermissionsData]{}, "Maintenance permissions").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/maintenance/info").
		Tags("maintenance").
		Summary("Get Docker system information").
		Description("Returns detailed Docker system information including disk usage, images, containers, volumes, networks, and build cache").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[maintenance.MaintenanceInfo]{}, "Docker system information").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/maintenance/prune").
		Tags("maintenance").
		Summary("Prune Docker resources").
		Description("Removes unused Docker resources such as images, containers, volumes, networks, or build cache").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Body(maintenance.PruneRequest{}, "Prune request specifying the resource type to prune").
		Response(http.StatusOK, response.Response[maintenance.PruneResult]{}, "Prune operation result").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid prune type").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/servers/{serverid}/maintenance/resource").
		Tags("maintenance").
		Summary("Delete Docker resource").
		Description("Deletes a specific Docker resource (image, container, volume, or network) by ID").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Body(maintenance.DeleteRequest{}, "Delete request specifying the resource type and ID").
		Response(http.StatusOK, response.Response[maintenance.DeleteResult]{}, "Delete operation result").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid resource type or ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Files
	apiDoc.Document("GET", "/api/v1/admin/s3-buckets").
		Tags("s3-buckets").
		Summary("List S3 bucket configurations").
		Description("Returns every configured S3 bucket for backup storage. The secret access key is never included").
		Response(http.StatusOK, response.Response[[]s3buckets.BucketResponse]{}, "List of bucket configurations").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/s3-buckets").
		Tags("s3-buckets").
		Summary("Create an S3 bucket configuration").
		Description("Stores an S3 endpoint, bucket name and credentials for backup storage; the secret access key is encrypted at rest and never returned").
		Body(s3buckets.CreateRequest{}, "Bucket configuration including the secret access key").
		Response(http.StatusOK, response.Response[s3buckets.BucketResponse]{}, "Created bucket configuration").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/s3-buckets/{id}").
		Tags("s3-buckets").
		Summary("Update an S3 bucket configuration").
		Description("Updates the bucket configuration. Endpoint or bucket-name changes require exact empty backup history on every assigned server; an empty secret access key keeps the stored one").
		PathParam("id", "Bucket configuration ID").TypeInt().Required().
		Body(s3buckets.UpdateRequest{}, "Bucket configuration; empty secret access key keeps the stored secret").
		Response(http.StatusOK, response.Response[s3buckets.BucketResponse]{}, "Updated bucket configuration").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Bucket configuration not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Assigned server history remains, backup activity is running, or another storage assignment or bucket mutation is active").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "An assigned server's backup storage status could not be established").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/s3-buckets/{id}").
		Tags("s3-buckets").
		Summary("Delete an S3 bucket configuration").
		Description("Deletes the stored credentials and settings; the bucket and its contents in S3 are untouched").
		PathParam("id", "Bucket configuration ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[s3buckets.DeleteResponse]{}, "Bucket configuration deleted").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Bucket configuration not found").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/s3-buckets/{id}").
		Tags("s3-buckets").
		Summary("Get an S3 bucket configuration").
		PathParam("id", "Bucket configuration ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[s3buckets.BucketResponse]{}, "Bucket configuration").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Bucket configuration not found").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/backups/rebuild").
		Tags("backups").
		Summary("Rebuild a stack's backup history from its repository").
		Description("Reads the stack's restic repository on the agent and adds any backup runs that are missing from the agent's metadata; existing metadata is never overwritten. Requires backups to be enabled with an encryption password on the server").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[backups.RebuildResult]{}, "Rebuild result with run counts and agent output").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backups not enabled for this server").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/servers/{serverid}/stacks/{stackname}/backups/{backupid}").
		Tags("backups").
		Summary("Delete a stack backup").
		Description("Deletes a backup run's snapshots from the agent's repository and removes its metadata; reclaims repository space").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("backupid", "Backup run ID").Required().
		Response(http.StatusOK, response.Response[backups.DeleteResponse]{}, "Backup deleted").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Backup not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Repository in use by another operation").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/backups").
		Tags("backups").
		Summary("List backup coverage across every reachable server").
		Description("Returns each server the caller can see, with the stacks on it that the caller may read backups for. Includes stacks that have never been backed up, and stacks whose directory no longer exists but whose backups remain").
		Response(http.StatusOK, response.Response[backups.OverviewResponse]{}, "Backup coverage per server").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/backups").
		Tags("backups").
		Summary("List stack backups").
		Description("Returns one page of the stack's backup run summaries, newest first, with the total run count and whether backups are configured on the agent; full component detail comes from the single-backup endpoint").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("limit", "Page size (default 20, maximum 100)").TypeInt().Optional().
		QueryParam("offset", "Number of runs to skip").TypeInt().Optional().
		Response(http.StatusOK, response.Response[backups.ListResponse]{}, "Backup run summaries").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/backups/{backupid}").
		Tags("backups").
		Summary("Get a stack backup").
		Description("Returns a single backup run including its per-component snapshots and any skipped mounts").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("backupid", "Backup run ID").Required().
		Response(http.StatusOK, response.Response[backups.Run]{}, "Backup run detail").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Backup not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/backups/{backupid}/files").
		Tags("backups").
		Summary("List files inside a backup").
		Description("Returns one directory level of a backup component's snapshot. Requires both backups.read and files.read on the stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("backupid", "Backup run ID").Required().
		QueryParam("component", "Backup component ID").Required().
		QueryParam("path", "Directory inside the component (default the component root)").Optional().
		Response(http.StatusOK, response.Response[backups.BackupFileListing]{}, "Directory listing").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions, or the component holds secrets, which cannot be browsed").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Backup, component or path not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backups not enabled for this server, or repository in use").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/backups/{backupid}/download").
		Tags("backups").
		Summary("Download files from a backup").
		Description("Streams a single selected file as-is, or any folder / multi-path selection as a tar.gz archive. Requires both backups.read and files.read on the stack").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("backupid", "Backup run ID").Required().
		QueryParam("component", "Backup component ID").Required().
		QueryParam("path", "File or directory to download; repeat for a multi-path selection").Required().
		ResponseBinary(http.StatusOK, "application/octet-stream", "File content, or a tar.gz archive for folder and multi-path selections").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions, or the component holds secrets, which cannot be downloaded").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Backup, component or path not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backups not enabled for this server, or repository in use").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/files").
		Tags("files").
		Summary("List directory contents").
		Description("Returns the contents of a directory within a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("filePath", "Directory path to list").Optional().
		Response(http.StatusOK, response.Response[files.DirectoryListing]{}, "Directory listing").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/files/read").
		Tags("files").
		Summary("Read file contents").
		Description("Returns the contents of a file within a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("filePath", "File path to read").Required().
		Response(http.StatusOK, response.Response[files.FileContent]{}, "File contents").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Path parameter is required").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/secrets").
		Tags("secrets").
		Summary("List stack secrets").
		Description("Lists the stack's secrets: name, when it was last written, and the absolute path on the server to reference as a compose secret file. Values are never returned. Requires secrets.manage.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[secrets.ListSecretsData]{}, "Secrets of the stack").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/servers/{serverid}/stacks/{stackname}/secrets/{name}").
		Tags("secrets").
		Summary("Set a stack secret").
		Description("Creates or replaces a secret's value. The value is written on the server and can never be read back through Berth. Requires secrets.manage.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("name", "Secret name: letters, digits, dots, dashes and underscores, not starting with a dot").Required().
		Body(secrets.SetSecretRequest{}, "The secret value").
		Response(http.StatusNoContent, nil, "Secret written").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid name or value").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/secrets/{name}/generate").
		Tags("secrets").
		Summary("Generate a stack secret").
		Description("Creates or replaces a secret with a random value generated on the server. Nobody sees the value. Every setting is optional: length 4 to 256 (default 32); lowercase, uppercase and digits default on, symbols (!#%&*+-=?@^_~) and exclude_ambiguous (drops 0 O o 1 l I) default off. At least one character set must be on, and the value contains at least one character from each. Requires secrets.manage.").
		Body(secrets.GenerateSecretRequest{}, "Generation settings").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("name", "Secret name").Required().
		Response(http.StatusNoContent, nil, "Secret generated").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid name or generation settings").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Stack not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/servers/{serverid}/stacks/{stackname}/secrets/{name}").
		Tags("secrets").
		Summary("Delete a stack secret").
		Description("Deletes a secret file. Containers already running keep the copy they mounted until recreated. Requires secrets.manage.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		PathParam("name", "Secret name").Required().
		Response(http.StatusNoContent, nil, "Secret deleted").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid name").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Secret or stack not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/servers/{serverid}/compose-grants").
		Tags("compose-grants").
		Summary("List compose grants of a server's stacks").
		Description("Lists, for each stack the caller can read, its compose grants, the policy violations of its current compose content and any load error, plus the grant types the agent accepts. Requires admin.servers.read; an API key also limits the stacks to its own stacks.read patterns.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[composegrants.ServerOverview]{}, "Compose grants of the server's stacks").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Server is not active").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/servers/{serverid}/stacks/{stackname}/compose-grants").
		Tags("compose-grants").
		Summary("Get a stack's compose grants").
		Description("Returns the stack's compose grants, the policy violations of its current compose content, any load error and the grant types the agent accepts. Requires admin.servers.read and stacks.read on the stack.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Response(http.StatusOK, response.Response[composegrants.Status]{}, "Compose grants of the stack").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid stack name").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server or stack not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Server is not active").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's grants or compose content cannot be read").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/servers/{serverid}/stacks/{stackname}/compose-grants").
		Tags("compose-grants").
		Summary("Replace a stack's compose grants").
		Description("Replaces the whole grant document of the stack and returns its new status. Unknown fields are refused. The agent refuses grant types outside its configured ceiling and host paths that overlap another stack's grants. Every attempt is audited. Requires admin.servers.write and stacks.read on the stack.").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(composegrants.Grants{}, "The complete grant document").
		Response(http.StatusOK, response.Response[composegrants.Status]{}, "Grants stored").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid grant document, or a grant the agent refuses").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server or stack not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Server is not active").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "The stack's compose content cannot be read").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/write").
		Tags("files").
		Summary("Write file contents").
		Description("Writes content to a file within a stack's file system. An existing file keeps its permissions and owner unless the request sets them. With create_only the request is refused when the path is already in use").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.WriteFileRequest{}, "File write request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "File written successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/upload").
		Tags("files").
		Summary("Upload a file").
		Description("Uploads a file to a stack's file system using multipart form data. mode is octal, owner_id and group_id are numeric. An existing file is replaced and keeps its permissions and owner unless the request sets them. With create_only set to true the request is refused when the path is already in use").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		BodyMultipart("File upload with optional destination path").
		FileField("file", true).
		Field("filePath", false).
		Field("mode", false).
		Field("owner_id", false).
		Field("group_id", false).
		Field("create_only", false).
		Done().
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "File uploaded successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "File is missing, a field is invalid or the agent refused the upload").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/mkdir").
		Tags("files").
		Summary("Create directory").
		Description("Creates a new directory within a stack's file system. With create_only the request is refused when the path is already in use").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.CreateDirectoryRequest{}, "Directory creation request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "Directory created successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/servers/{serverid}/stacks/{stackname}/files/delete").
		Tags("files").
		Summary("Delete file or directory").
		Description("Deletes a file or directory from a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.DeleteRequest{}, "Delete request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "File or directory deleted successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/rename").
		Tags("files").
		Summary("Rename file or directory").
		Description("Renames or moves a file or directory within a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.RenameRequest{}, "Rename request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "File or directory renamed successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/copy").
		Tags("files").
		Summary("Copy file or directory").
		Description("Copies a file or directory within a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.CopyRequest{}, "Copy request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "File or directory copied successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/chmod").
		Tags("files").
		Summary("Change file permissions").
		Description("Changes the permissions (mode) of a file or directory. With recursive, files get exactly the mode and directories can also be opened by everyone who may read them").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.ChmodRequest{}, "Chmod request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "Permissions changed successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks/{stackname}/files/chown").
		Tags("files").
		Summary("Change file ownership").
		Description("Changes the owner and/or group of a file or directory").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		Body(files.ChownRequest{}, "Chown request").
		Response(http.StatusOK, response.Response[files.FileMessageData]{}, "Ownership changed successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/files/download").
		Tags("files").
		Summary("Download a file").
		Description("Downloads a file from a stack's file system").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("filePath", "File path to download").Required().
		QueryParam("filename", "Optional filename for the downloaded file").Optional().
		ResponseBinary(http.StatusOK, "application/octet-stream", "File content").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Path parameter is required").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/{stackname}/files/stats").
		Tags("files").
		Summary("Get directory statistics").
		Description("Returns statistics about a directory including most common owner, group, and mode").
		PathParam("serverid", "Server ID").TypeInt().Required().
		PathParam("stackname", "Stack name").Required().
		QueryParam("filePath", "Directory path").Optional().
		Response(http.StatusOK, response.Response[files.DirectoryStats]{}, "Directory statistics").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/servers/{serverid}/stacks/can-create").
		Tags("stacks").
		Summary("Check if user can create stacks").
		Description("Returns whether the authenticated user has permission to create stacks on the server").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[stack.CanCreateStackData]{}, "Can create response").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/servers/{serverid}/stacks").
		Tags("stacks").
		Summary("Create a new stack").
		Description("Creates a new stack on the server").
		PathParam("serverid", "Server ID").TypeInt().Required().
		Body(stack.CreateStackRequest{}, "Stack creation request").
		Response(http.StatusCreated, response.Response[stack.CreateStackData]{}, "Stack created successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Permission denied").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Stack already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Operation Logs
	apiDoc.Document("GET", "/api/v1/admin/operation-logs").
		Tags("admin").
		Summary("List all operation logs").
		Description("Returns paginated list of all operation logs. Requires admin permissions.").
		QueryParam("page", "Page number").TypeInt().Default(1).Min(1).
		QueryParam("page_size", "Number of items per page").TypeInt().Default(20).Min(1).Max(100).
		QueryParam("search", "Search term for stack name, command, or operation ID").Optional().
		QueryParam("server_id", "Filter by server ID").Optional().
		QueryParam("stack_name", "Filter by stack name (partial match)").Optional().
		QueryParam("command", "Filter by command").Optional().
		QueryParam("status", "Filter by status").Enum("complete", "incomplete", "failed", "success").Optional().
		QueryParam("days_back", "Only return logs from the last N days").TypeInt().Min(1).Optional().
		Response(http.StatusOK, response.Response[[]operationlogs.OperationLogInfo]{}, "Paginated list of operation logs").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/operation-logs/stats").
		Tags("admin").
		Summary("Get operation logs statistics").
		Description("Returns aggregated statistics for all operation logs. Requires admin permissions.").
		Response(http.StatusOK, response.Response[operationlogs.OperationLogStatsData]{}, "Operation logs statistics").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/operation-logs/{id}").
		Tags("admin").
		Summary("Get operation log details").
		Description("Returns detailed information about a specific operation log including all messages. Requires admin permissions.").
		PathParam("id", "Operation log ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[operationlogs.OperationLogDetailData]{}, "Operation log details with messages").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid operation log ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Operation log not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Security Audit Logs
	apiDoc.Document("GET", "/api/v1/admin/security-audit-logs").
		Tags("admin").
		Summary("List security audit logs").
		Description("Returns paginated list of security audit logs. Requires admin permissions.").
		QueryParam("page", "Page number").TypeInt().Default(1).Min(1).
		QueryParam("per_page", "Number of items per page").TypeInt().Min(1).Required().
		QueryParam("event_type", "Filter by event type").Optional().
		QueryParam("event_category", "Filter by event category").Optional().
		QueryParam("severity", "Filter by severity").Optional().
		QueryParam("actor_user_id", "Filter by actor user ID").Optional().
		QueryParam("success", "Filter by success status (true/false)").Optional().
		QueryParam("start_date", "Filter by start date (RFC3339 format)").Optional().
		QueryParam("end_date", "Filter by end date (RFC3339 format)").Optional().
		QueryParam("search", "Search in actor username, target name, or event type").Optional().
		Response(http.StatusOK, response.Response[[]security.SecurityAuditLogInfo]{}, "Paginated list of security audit logs").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request parameters").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/security-audit-logs/stats").
		Tags("admin").
		Summary("Get security audit statistics").
		Description("Returns aggregated statistics for security audit logs. Requires admin permissions.").
		Response(http.StatusOK, response.Response[security.StatsResponseData]{}, "Security audit statistics").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/security-audit-logs/{id}").
		Tags("admin").
		Summary("Get security audit log details").
		Description("Returns detailed information about a specific security audit log. Requires admin permissions.").
		PathParam("id", "Security audit log ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[security.SecurityAuditLogInfo]{}, "Security audit log details").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid log ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Log not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin User Management
	apiDoc.Document("GET", "/api/v1/admin/users").
		Tags("admin").
		Summary("List all users").
		Description("List all users. Requires admin permissions.").
		Response(http.StatusOK, response.Response[rbac.ListUsersData]{}, "List of users").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/users/{id}/roles").
		Tags("admin").
		Summary("Get user with roles").
		Description("Returns user details and all available roles. Requires admin permissions.").
		PathParam("id", "User ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[rbac.GetUserRolesData]{}, "User with roles").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "User not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/users/{id}").
		Tags("admin").
		Summary("Delete a user").
		Description("Deletes a user and revokes their sessions, API keys and other credentials. Operation history is retained. Requires admin permissions.").
		PathParam("id", "User ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[rbac.MessageData]{}, "User deleted successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or attempt to delete own account").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "User not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Deletion would leave no administrator").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/users").
		Tags("admin").
		Summary("Create a new user").
		Description("Creates a new user account. Requires admin permissions.").
		Body(rbac.CreateUserRequest{}, "User details").
		Response(http.StatusCreated, response.Response[user.UserInfo]{}, "User created successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or user already exists").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/users/assign-role").
		Tags("admin").
		Summary("Assign a role to a user").
		Description("Assigns a role to a user. Requires admin permissions.").
		Body(rbac.AssignRoleRequest{}, "User and role IDs").
		Response(http.StatusOK, response.Response[rbac.MessageData]{}, "Role assigned successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/users/revoke-role").
		Tags("admin").
		Summary("Revoke a role from a user").
		Description("Revokes a role from a user. Requires admin permissions.").
		Body(rbac.RevokeRoleRequest{}, "User and role IDs").
		Response(http.StatusOK, response.Response[rbac.MessageData]{}, "Role revoked successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Revocation would leave no administrator").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Role Management
	apiDoc.Document("GET", "/api/v1/admin/roles").
		Tags("admin").
		Summary("List all roles").
		Description("List all roles. Requires admin permissions.").
		Response(http.StatusOK, response.Response[rbac.ListRolesData]{}, "List of roles").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/roles").
		Tags("admin").
		Summary("Create a new role").
		Description("Creates a new role. Requires admin permissions.").
		Body(rbac.CreateRoleRequest{}, "Role details").
		Response(http.StatusCreated, response.Response[user.RoleWithPermissions]{}, "Role created successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A role with this name already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/roles/{id}").
		Tags("admin").
		Summary("Update a role").
		Description("Updates an existing role. Requires admin permissions.").
		PathParam("id", "Role ID").TypeInt().Required().
		Body(rbac.UpdateRoleRequest{}, "Role details").
		Response(http.StatusOK, response.Response[user.RoleWithPermissions]{}, "Role updated successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/roles/{id}").
		Tags("admin").
		Summary("Delete a role").
		Description("Deletes a role. Requires admin permissions.").
		PathParam("id", "Role ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[rbac.MessageData]{}, "Role deleted successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Role Stack Permissions
	apiDoc.Document("GET", "/api/v1/admin/roles/{roleId}/stack-permissions").
		Tags("admin").
		Summary("List role stack permissions").
		Description("Returns the role details, available servers, permissions, and current permission rules. Requires admin permissions.").
		PathParam("roleId", "Role ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[rbac.ListRoleStackPermissionsData]{}, "Role stack permissions").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Cannot manage permissions for admin role").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Role not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/roles/{roleId}/stack-permissions").
		Tags("admin").
		Summary("Create a role stack permission").
		Description("Creates a new rule for a role-eligible permission on a server with a stack pattern. Requires admin permissions.").
		PathParam("roleId", "Role ID").TypeInt().Required().
		Body(rbac.CreateStackPermissionRequest{}, "Permission rule details").
		Response(http.StatusCreated, response.Response[rbac.MessageData]{}, "Permission rule created").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or stack pattern, administrator role, unknown server, duplicate rule, or API-key-only permission").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Role or permission not found").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/roles/{roleId}/stack-permissions").
		Tags("admin").
		Summary("Replace a role's stack permissions").
		Description("Replaces every stack permission rule of a role with the given list in one transaction. Each rule is checked with the same rules as creating a single one; if any rule cannot be saved nothing changes and the response names each failing rule by its index (details key rules.N). Duplicate rules are merged and unchanged rules keep their IDs. An empty list removes every rule. Requires admin permissions.").
		PathParam("roleId", "Role ID").TypeInt().Required().
		Body(rbac.ReplaceStackPermissionsRequest{}, "The complete desired rule list").
		Response(http.StatusOK, response.Response[[]rbac.StackPermissionRule]{}, "Rules after the replacement").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or administrator role").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Role not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "Some rules cannot be saved; nothing was changed").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/roles/{roleId}/stack-permissions/{permissionId}").
		Tags("admin").
		Summary("Delete a role stack permission").
		Description("Deletes a permission rule from a role. Requires admin permissions.").
		PathParam("roleId", "Role ID").TypeInt().Required().
		PathParam("permissionId", "Permission rule ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[rbac.MessageData]{}, "Permission rule deleted").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Permissions
	apiDoc.Document("GET", "/api/v1/admin/permissions").
		Tags("admin").
		Summary("List all permissions").
		Description("Returns list of all permissions. Use ?type=role to filter out API-key-only permissions. Requires admin access.").
		QueryParam("type", "Filter type - use 'role' to exclude API-key-only permissions").Optional().
		Response(http.StatusOK, response.Response[rbac.ListPermissionsData]{}, "List of permissions").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Servers
	apiDoc.Document("GET", "/api/v1/admin/servers").
		Tags("admin").
		Summary("List all servers").
		Description("Returns list of all servers. Requires admin access.").
		Response(http.StatusOK, response.Response[server.AdminListServersData]{}, "List of servers").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/servers/{id}").
		Tags("admin").
		Summary("Get a server").
		Description("Returns a single server by ID. Requires admin access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[server.GetServerData]{}, "Server details").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/servers/{id}/backup-storage").
		Tags("backups").
		Summary("Read a server's backup storage history status").
		Description("Returns exact agent-local backup history counts for storage lifecycle decisions. Requires admin server read access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[backups.HistoryState]{}, "Authoritative backup storage history status").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin server read access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backup activity is running").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Backup storage status could not be established").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/servers/{id}/backup-storage/abandon").
		Tags("backups").
		Summary("Abandon a server's backup history").
		Description("Removes the agent-local backup history used by Berth without reading or deleting repository data. Returns exact full or partial results; an HTTP 200 does not mean every history entry was removed. The request body must contain zero bytes. Requires admin server write access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[backups.AbandonBackupStorageResult]{}, "Authoritative full or partial abandonment result").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID or non-empty request body").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin server write access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backup activity is running").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "A signed authoritative abandonment result could not be established").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/servers/{id}/backup-storage/delete-all").
		Tags("backups").
		Summary("Delete every backup for a server").
		Description("Attempts every stack repository using the server's stored backup password and storage assignment. Returns exact full or partial results; an HTTP 200 does not mean every backup was deleted. Requires admin server write access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[backups.DeleteAllResult]{}, "Authoritative full or partial deletion result").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid server ID or non-empty request body").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin server write access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backup activity is running or no backup password is configured").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "A signed authoritative deletion result could not be established").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/servers").
		Tags("admin").
		Summary("Create a new server").
		Description("Create a new server connection. Requires admin access.").
		Body(server.AdminCreateServerRequest{}, "Server details").
		Response(http.StatusCreated, response.Response[server.AdminCreateServerData]{}, "Server created").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A server with this name already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/servers/{id}").
		Tags("admin").
		Summary("Update a server").
		Description("Update an existing server connection. Requires admin access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Body(server.AdminUpdateServerRequest{}, "Server details").
		Response(http.StatusOK, response.Response[server.AdminUpdateServerData]{}, "Server updated").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A server with this name already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/servers/{id}").
		Tags("admin").
		Summary("Delete a server").
		Description("Delete a server connection after confirming its agent-local backup history is empty. Backup repository data is never deleted by this action. Requires admin access.").
		PathParam("id", "Server ID").TypeInt().Required().
		QueryParam("force", "Set to true to delete even when backup storage status cannot be verified. A known remaining backup history or a running backup that the agent reports still blocks the delete. The backup repository data is left in place and the encryption password stored with the server row is lost.").
		TypeBool().Optional().
		Response(http.StatusOK, response.Response[server.MessageData]{}, "Server deleted").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "Backup history remains or backup activity is running").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Backup storage status could not be established").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/servers/{id}/test").
		Tags("admin").
		Summary("Test server connection").
		Description("Test the connection to a server. Requires admin access.").
		PathParam("id", "Server ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[server.MessageData]{}, "Connection successful").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusServiceUnavailable, response.ErrorResponseBody{}, "Connection test failed").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/servers/{id}/agent-bundle").
		Tags("admin").
		Summary("Issue agent certificate bundle").
		Description("Issue a new signing certificate for this server's agent and return it with its key and the berth certificate authority as a tar.gz. The key is returned once and never stored. Issuing replaces any previously issued certificate for this server, which stops working immediately. Requires admin access.").
		PathParam("id", "Server ID").TypeInt().Required().
		ResponseBinary(http.StatusOK, "application/gzip", "Certificate bundle containing agent.crt, agent.key and ca.crt").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Server not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to issue the agent certificate bundle").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/agent-authority").
		Tags("admin").
		Summary("Get agent certificate authority status").
		Description("Return whether berth's agent certificate authority exists, when it expires, and the expiry and fingerprint of the client certificate berth presents to agents. Requires admin access.").
		Response(http.StatusOK, response.Response[server.AgentAuthorityData]{}, "Authority status").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to read the agent certificate authority").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/agent-authority/client-certificate").
		Tags("admin").
		Summary("Reissue the client certificate").
		Description("Issue a new client certificate for berth to present to agents. Agents trust the certificate authority rather than this certificate, so no agent needs reinstalling or restarting. Requires admin access.").
		Response(http.StatusOK, response.Response[server.MessageData]{}, "Client certificate reissued").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to reissue the client certificate").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/agent-authority/rotate").
		Tags("admin").
		Summary("Rotate the certificate authority").
		Description("Replace the certificate authority and its key, and issue berth a new client certificate under it. Every certificate issued by the previous authority stops being trusted, so berth cannot reach any agent until a new bundle is installed on each one. Requires admin access.").
		Response(http.StatusOK, response.Response[server.MessageData]{}, "Authority rotated").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Failed to rotate the certificate authority").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Admin Migration
	apiDoc.Document("POST", "/api/v1/admin/migration/export").
		Tags("admin").
		Summary("Export data").
		Description("Export the whole setup (users, roles, servers with their credentials, registries, buckets, API keys, notifications and schedules) as a file encrypted with the given password. Requires admin.system.export permission.").
		Body(dataexport.ExportRequest{}, "Export password (min 12 characters)").
		ResponseBinary(http.StatusOK, "application/octet-stream", "Encrypted backup file").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or password too short").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Export failed").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/migration/import").
		Tags("admin").
		Summary("Import data").
		Description("Replace the whole setup with the contents of an export. Operation logs, scans and other history are cleared, the security audit log is kept, schedules arrive paused and everyone is signed out. Berth then restarts. Requires admin.system.import permission.").
		BodyMultipart("Backup file and decryption password").
		Field("password", true).
		FileField("backup_file", true).
		Response(http.StatusOK, response.Response[dataexport.ImportData]{}, "Import completed successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Missing file or password, or the file cannot be imported. Nothing was changed").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Admin access required").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Import failed").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// User Operation Logs
	apiDoc.Document("GET", "/api/v1/operation-logs").
		Tags("operation-logs").
		Summary("List user's operation logs").
		Description("Returns paginated list of operation logs for the authenticated user.").
		QueryParam("page", "Page number").TypeInt().Default(1).Min(1).
		QueryParam("page_size", "Number of items per page").TypeInt().Default(20).Min(1).Max(100).
		QueryParam("search", "Search term for stack name, command, or operation ID").Optional().
		QueryParam("server_id", "Filter by server ID").Optional().
		QueryParam("stack_name", "Filter by stack name (partial match)").Optional().
		QueryParam("command", "Filter by command").Optional().
		QueryParam("status", "Filter by status").Enum("complete", "incomplete", "failed", "success").Optional().
		QueryParam("days_back", "Only return logs from the last N days").TypeInt().Min(1).Optional().
		Response(http.StatusOK, response.Response[[]operationlogs.OperationLogInfo]{}, "Paginated list of operation logs").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/operation-logs/stats").
		Tags("operation-logs").
		Summary("Get user's operation logs statistics").
		Description("Returns aggregated statistics for the authenticated user's operation logs.").
		Response(http.StatusOK, response.Response[operationlogs.OperationLogStatsData]{}, "Operation logs statistics").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/operation-logs/{id}").
		Tags("operation-logs").
		Summary("Get operation log details").
		Description("Returns detailed information about a specific operation log including all messages. Only returns logs belonging to the authenticated user.").
		PathParam("id", "Operation log ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[operationlogs.OperationLogDetailData]{}, "Operation log details with messages").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid operation log ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Operation log not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/operation-logs/by-operation-id/{operationId}").
		Tags("operation-logs").
		Summary("Get operation log details by operation ID").
		Description("Returns detailed information about a specific operation log by its operation ID. Only returns logs belonging to the authenticated user.").
		PathParam("operationId", "Operation ID (UUID)").Required().
		Response(http.StatusOK, response.Response[operationlogs.OperationLogDetailData]{}, "Operation log details with messages").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Operation ID is required").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Operation log not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/running-operations").
		Tags("operation-logs").
		Summary("Get running operations").
		Description("Returns list of currently running operations for the authenticated user.").
		Response(http.StatusOK, response.Response[operationlogs.RunningOperationsData]{}, "List of running operations").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// API Keys
	apiDoc.Document("GET", "/api/v1/api-keys").
		Tags("api-keys").
		Summary("List API keys").
		Description("Returns all API keys belonging to the authenticated user.").
		Response(http.StatusOK, response.Response[[]apikey.APIKeyInfo]{}, "List of API keys").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/api-keys/{id}").
		Tags("api-keys").
		Summary("Get API key").
		Description("Returns details of a specific API key.").
		PathParam("id", "API key ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[apikey.APIKeyInfo]{}, "API key details").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid API key ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "API key not found").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/api-keys").
		Tags("api-keys").
		Summary("Create API key").
		Description("Creates a new API key for the authenticated user. The plain key is only returned once at creation time.").
		Body(apikey.CreateAPIKeyRequest{}, "API key creation request").
		Response(http.StatusCreated, response.Response[apikey.CreateAPIKeyData]{}, "API key created successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/api-keys/{id}").
		Tags("api-keys").
		Summary("Revoke API key").
		Description("Revokes (deletes) an API key. This action cannot be undone.").
		PathParam("id", "API key ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[apikey.MessageData]{}, "API key revoked successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid API key ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "API key not found").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/api-keys/{id}/scopes").
		Tags("api-keys").
		Summary("List API key scopes").
		Description("Returns all scopes configured for a specific API key.").
		PathParam("id", "API key ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[[]apikey.APIKeyScopeInfo]{}, "List of scopes").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid API key ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "API key not found").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/api-keys/{id}/scopes").
		Tags("api-keys").
		Summary("Add scope to API key").
		Description("Adds a new permission scope to an API key. The scope limits what the API key can access.").
		PathParam("id", "API key ID").TypeInt().Required().
		Body(apikey.AddScopeRequest{}, "Scope details").
		Response(http.StatusCreated, response.Response[apikey.MessageData]{}, "Scope added successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/api-keys/{id}/scopes").
		Tags("api-keys").
		Summary("Replace API key scopes").
		Description("Replaces every scope of an API key with the given list in one transaction. Each entry is checked with the same rules as adding a single scope; if any entry cannot be granted nothing changes and the response names each failing entry by its index (details key scopes.N). Duplicate entries are merged. An empty list removes every scope.").
		PathParam("id", "API key ID").TypeInt().Required().
		Body(apikey.ReplaceScopesRequest{}, "The complete desired scope list").
		Response(http.StatusOK, response.Response[[]apikey.APIKeyScopeInfo]{}, "Scopes after the replacement").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "API key not found").
		Response(http.StatusUnprocessableEntity, response.ErrorResponseBody{}, "Some entries cannot be granted; nothing was changed").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/api-keys/grantable-permissions").
		Tags("api-keys").
		Summary("List permissions the caller can grant to API keys").
		Description("Returns every permission with its description, the permissions the caller can grant on all servers, and per accessible server the permissions the caller can grant there. Uses the same rules as adding a scope.").
		Response(http.StatusOK, response.Response[apikey.GrantablePermissionsData]{}, "Grantable permissions").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/api-keys/{id}/scopes/{scopeId}").
		Tags("api-keys").
		Summary("Remove scope from API key").
		Description("Removes a permission scope from an API key.").
		PathParam("id", "API key ID").TypeInt().Required().
		PathParam("scopeId", "Scope ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[apikey.MessageData]{}, "Scope removed successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid scope ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Scope not found").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules").
		Tags("schedules").
		Summary("List scheduled jobs").
		Description("Lists the scheduled jobs the caller can see: their own jobs, every job for an administrator, and jobs where the caller holds schedules.manage on the stack of every target of the job. API keys cannot use this route.").
		Response(http.StatusOK, response.Response[[]schedules.JobInfo]{}, "Visible scheduled jobs").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/schedules").
		Tags("schedules").
		Summary("Create a scheduled job").
		Description("Creates a job, owned by the caller, with an ordered list of targets. Each target is a stack on a server with its own steps, and targets run one at a time in order. When a target fails the run stops, unless that target has continue_on_failure, in which case the remaining targets still run and the run is reported as failed. Steps are pull, up, compose (docker compose up, down, start, stop, restart or pull with optional services and options; down cannot remove volumes), backup, command (run in one service container with docker compose exec, arguments passed unchanged) and wait_healthy (optionally limited to some services); a step with run_after_failure also runs after an earlier step of the same target failed. The same server and stack can appear in more than one target. The caller needs schedules.manage and stacks.read on the stack of every target, plus stacks.manage for targets with a pull, up, compose or command step and backups.manage for targets with a backup step. Each run checks these permissions again. API keys cannot use this route.").
		Body(schedules.JobRequest{}, "Job settings; targets run in the order given").
		Response(http.StatusCreated, response.Response[schedules.JobInfo]{}, "Job created").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid settings").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Missing permissions on a target's stack, or called with an API key").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules/next-runs").
		Tags("schedules").
		Summary("Preview the next runs of a schedule").
		Description("Returns the next five run times of a five-field cron expression in a timezone, or the reason it is refused. API keys cannot use this route.").
		QueryParam("cron_expression", "Five-field cron expression").Required().
		QueryParam("timezone", "IANA timezone name").Required().
		Response(http.StatusOK, response.Response[schedules.NextRunsData]{}, "Next run times").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid cron expression or timezone").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules/{id}").
		Tags("schedules").
		Summary("Get a scheduled job").
		Description("Returns a visible job. Its runs are listed by GET /api/v1/schedules/{id}/runs. A job the caller cannot see is reported as not found. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[schedules.JobInfo]{}, "Job").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/schedules/{id}").
		Tags("schedules").
		Summary("Change a scheduled job").
		Description("Replaces the job's settings and targets; every target needs at least one step. Only the owner or an administrator can change a job, and the caller needs the same permissions as for creating it. The owner does not change. A paused job stays paused. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Body(schedules.JobRequest{}, "Job settings; targets run in the order given").
		Response(http.StatusOK, response.Response[schedules.JobInfo]{}, "Job changed").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid settings").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Not the owner or an administrator, missing permissions on a target's stack, or called with an API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/schedules/{id}").
		Tags("schedules").
		Summary("Delete a scheduled job").
		Description("Deletes the job. Only the owner or an administrator can delete a job, and not while one of its runs is in progress. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[schedules.DeleteResponse]{}, "Job deleted").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Not the owner or an administrator, or called with an API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A run of the job is in progress").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/schedules/{id}/pause").
		Tags("schedules").
		Summary("Pause a scheduled job").
		Description("Stops future runs and records who paused the job. A run in progress stops before its next target. Anyone who can see the job can pause it. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[schedules.JobInfo]{}, "Job paused").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/schedules/{id}/resume").
		Tags("schedules").
		Summary("Resume a scheduled job").
		Description("Schedules the next run from now; runs missed while paused are not caught up. Only an administrator, or a caller with the permissions needed to create the job, can resume it; the job's can_operate field says whether the caller can. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[schedules.JobInfo]{}, "Job resumed").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Missing permissions on a target of the job, or called with an API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/schedules/{id}/runs").
		Tags("schedules").
		Summary("Run a scheduled job now").
		Description("Starts a run straight away, also for a paused job, and returns it while it continues in the background. The run uses the caller's permissions, checked again before each target, and its operations are recorded under the caller. It ignores the window end and does not change the next scheduled run. Only an administrator, or a caller with the permissions needed to create the job, can start one; the job's can_operate field says whether the caller can. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		Response(http.StatusCreated, response.Response[schedules.JobRunSummary]{}, "Run started").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Missing permissions on a target of the job, or called with an API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A run of the job is in progress").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules/{id}/runs").
		Tags("schedules").
		Summary("List a scheduled job's runs").
		Description("Returns the runs of a visible job one page at a time, newest first. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		QueryParam("page", "Page number").TypeInt().Default(1).Min(1).
		QueryParam("per_page", "Number of runs per page").TypeInt().Default(20).Min(1).Max(100).
		Response(http.StatusOK, response.Response[[]schedules.JobRunSummary]{}, "Paginated list of runs").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job ID or page").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules/{id}/runs/{runid}/steps/{stepid}/output").
		Tags("schedules").
		Summary("Get the output of a scheduled job run step").
		Description("Returns the operation log and messages of one step of a run, for anyone who can see the job, whoever the operation was recorded under. The output of a command step also needs stacks.read on the stack on that step's server. Steps that ran no operation, and output removed by operation log retention, answer 404. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		PathParam("runid", "Run ID").TypeInt().Required().
		PathParam("stepid", "Step ID from the run's targets").TypeInt().Required().
		Response(http.StatusOK, response.Response[operationlogs.OperationLogDetailData]{}, "Operation log details with messages").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job, run or step ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Command output without stacks.read on that server, or called with an API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job, run or step not found, the step has no output, or its output is no longer kept").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/schedules/{id}/runs/{runid}").
		Tags("schedules").
		Summary("Get a scheduled job run").
		Description("Returns one run of a visible job with the result for each target and each step, including the exit code and operation log ID of steps that ran an operation. API keys cannot use this route.").
		PathParam("id", "Job ID").TypeInt().Required().
		PathParam("runid", "Run ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[schedules.JobRunDetail]{}, "Run and per-server results").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid job or run ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Job or run not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/monitoring").
		Tags("monitoring").
		Summary("Read the monitoring report").
		Description("Returns server reachability with stack health, scheduled job states, image update counts and the critical and high vulnerability counts of each stack's latest completed scan. Names and states only: hosts, ports, paths, images, environment values, users, operation output and run reasons are never included. Server and stack health is collected from the agents at most once every 60 seconds; collected_at gives its age. Requires MONITORING_ENDPOINT_ENABLED and a monitoring token sent as Authorization: Bearer. Without both, the route answers exactly as a route that does not exist would.").
		Response(http.StatusOK, response.Response[monitoring.Report]{}, "Monitoring report").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Refused, as for a route that does not exist").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Refused, as for a route that does not exist").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/monitoring-tokens").
		Tags("monitoring").
		Summary("List monitoring tokens").
		Description("Returns the monitoring tokens and whether the server configuration enables the monitoring endpoint. Token values are never returned. API keys cannot use this route.").
		Response(http.StatusOK, response.Response[monitoring.TokenList]{}, "Monitoring tokens").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/monitoring-tokens").
		Tags("monitoring").
		Summary("Create a monitoring token").
		Description("Creates a named token for the monitoring endpoint. The value is returned once and only its hash is stored. Refused with 409 while the server configuration disables the endpoint. API keys cannot use this route.").
		Body(monitoring.CreateTokenRequest{}, "Token name").
		Response(http.StatusCreated, response.Response[monitoring.CreatedToken]{}, "Token created, with its value").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid name").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "The monitoring endpoint is disabled by the server configuration").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/monitoring-tokens/{id}").
		Tags("monitoring").
		Summary("Revoke a monitoring token").
		Description("Deletes the token; requests that send it are refused from then on. API keys cannot use this route.").
		PathParam("id", "Token ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[monitoring.RevokeResponse]{}, "Token revoked").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Token not found").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/notification-destinations").
		Tags("notifications").
		Summary("List notification destinations to choose for a job").
		Description("Returns the ID, name and kind of each notification destination, for choosing which ones a scheduled job notifies. Email addresses and webhook URLs are not included. API keys cannot use this route.").
		Response(http.StatusOK, response.Response[[]notifications.DestinationOption]{}, "Notification destinations").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "API keys cannot use this route").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/admin/notification-destinations").
		Tags("notifications").
		Summary("List notification destinations").
		Description("Returns every notification destination with its email addresses. Webhook URLs are never returned. API keys cannot use this route.").
		Response(http.StatusOK, response.Response[[]notifications.DestinationInfo]{}, "Notification destinations").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/notification-destinations").
		Tags("notifications").
		Summary("Create a notification destination").
		Description("Creates a named destination that scheduled jobs can notify: email with up to 10 addresses, sent through the server's mail settings, or a webhook URL that receives a JSON POST. The webhook URL is stored encrypted and never returned. API keys cannot use this route.").
		Body(notifications.DestinationRequest{}, "Destination settings").
		Response(http.StatusCreated, response.Response[notifications.DestinationInfo]{}, "Destination created").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid settings").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A destination with this name already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("PUT", "/api/v1/admin/notification-destinations/{id}").
		Tags("notifications").
		Summary("Change a notification destination").
		Description("Changes the name, the email addresses or the webhook URL. An empty webhook_url keeps the current URL. The kind cannot be changed. API keys cannot use this route.").
		PathParam("id", "Destination ID").TypeInt().Required().
		Body(notifications.DestinationRequest{}, "Destination settings").
		Response(http.StatusOK, response.Response[notifications.DestinationInfo]{}, "Destination changed").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid settings").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Destination not found").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "A destination with this name already exists").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("DELETE", "/api/v1/admin/notification-destinations/{id}").
		Tags("notifications").
		Summary("Delete a notification destination").
		Description("Deletes the destination and removes it from every scheduled job that notified it. API keys cannot use this route.").
		PathParam("id", "Destination ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[notifications.DeleteResponse]{}, "Destination deleted").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Destination not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/admin/notification-destinations/{id}/test").
		Tags("notifications").
		Summary("Send a test notification").
		Description("Sends a test notification to the destination and returns whether it was delivered and, if not, why. A failed delivery still answers 200. API keys cannot use this route.").
		PathParam("id", "Destination ID").TypeInt().Required().
		Response(http.StatusOK, response.Response[notifications.Delivery]{}, "Delivery result").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusForbidden, response.ErrorResponseBody{}, "Insufficient permissions or API key").
		Response(http.StatusNotFound, response.ErrorResponseBody{}, "Destination not found").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	// TOTP Management
	apiDoc.Document("GET", "/api/v1/totp/status").
		Tags("totp").
		Summary("Get TOTP status").
		Description("Returns whether two-factor authentication is enabled for the authenticated user.").
		Response(http.StatusOK, response.Response[auth.TOTPStatusData]{}, "TOTP status").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("GET", "/api/v1/totp/setup").
		Tags("totp").
		Summary("Get TOTP setup information").
		Description("Returns the QR code URI and secret for setting up two-factor authentication. Only available if TOTP is not already enabled.").
		Response(http.StatusOK, response.Response[auth.TOTPSetupData]{}, "TOTP setup information").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusConflict, response.ErrorResponseBody{}, "TOTP already enabled").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/totp/enable").
		Tags("totp").
		Summary("Enable TOTP").
		Description("Enables two-factor authentication after verifying the TOTP code from the authenticator app.").
		Body(auth.TOTPEnableRequest{}, "TOTP verification code").
		Response(http.StatusOK, response.Response[auth.TOTPMessageData]{}, "TOTP enabled successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid TOTP code").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/totp/disable").
		Tags("totp").
		Summary("Disable TOTP").
		Description("Disables two-factor authentication. Requires both the current TOTP code and password for security.").
		Body(auth.TOTPDisableRequest{}, "TOTP code and password").
		Response(http.StatusOK, response.Response[auth.TOTPMessageData]{}, "TOTP disabled successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Invalid TOTP code or password").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	// Profile
	apiDoc.Document("GET", "/api/v1/profile").
		Tags("profile").
		Summary("Get current user profile").
		Description("Returns the authenticated user's profile: UserInfo (including roles and TOTP status) for JWT callers, or UserIdentity (id and username only) for API-key callers.").
		ResponseOneOf(http.StatusOK, "User profile (JWT) or owner identity (API key)",
			response.Response[user.UserInfo]{},
			response.Response[user.UserIdentity]{},
		).
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "apiKey", "session").
		Build()

	// Sessions Management
	apiDoc.Document("POST", "/api/v1/sessions/revoke").
		Tags("sessions").
		Summary("Revoke a session").
		Description("Revokes a specific session by ID. The user will be logged out from that device.").
		Body(session.RevokeSessionRequest{}, "Session to revoke").
		Response(http.StatusOK, response.Response[session.SessionMessageData]{}, "Session revoked successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request or session ID").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()

	apiDoc.Document("POST", "/api/v1/sessions/revoke-all-others").
		Tags("sessions").
		Summary("Revoke all other sessions").
		Description("Revokes all sessions for the authenticated user except the current one.").
		Body(session.RevokeAllOtherSessionsRequest{}, "No body required").
		Response(http.StatusOK, response.Response[session.SessionMessageData]{}, "All other sessions revoked successfully").
		Response(http.StatusBadRequest, response.ErrorResponseBody{}, "Invalid request").
		Response(http.StatusUnauthorized, response.ErrorResponseBody{}, "Not authenticated").
		Response(http.StatusInternalServerError, response.ErrorResponseBody{}, "Internal server error").
		Security("bearerAuth", "session").
		Build()
}
