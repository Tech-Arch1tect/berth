package composegrants

import "errors"

var ErrStackNotFound = errors.New("stack not found")

type AgentRejectedError struct {
	Status int
	Reason string
}

func (e *AgentRejectedError) Error() string {
	return e.Reason
}

type HostPathGrant struct {
	Path     string `json:"path"`
	ReadOnly bool   `json:"read_only"`
}

type Grants struct {
	Networks       []string        `json:"networks"`
	Volumes        []string        `json:"volumes"`
	ContainerNames []string        `json:"container_names"`
	ExternalLinks  []string        `json:"external_links"`
	Capabilities   []string        `json:"capabilities"`
	Devices        []string        `json:"devices"`
	HostPaths      []HostPathGrant `json:"host_paths"`
	HostNamespaces []string        `json:"host_namespaces"`
	DockerSocket   bool            `json:"docker_socket"`
	Privileged     bool            `json:"privileged"`
	Build          []string        `json:"build"`
}

type Violation struct {
	Service string `json:"service,omitempty"`
	Key     string `json:"key"`
	Value   string `json:"value"`
	Grant   string `json:"grant,omitempty"`
	Reason  string `json:"reason,omitempty"`
}

type Status struct {
	Grants     Grants      `json:"grants"`
	Ceiling    []string    `json:"ceiling"`
	Violations []Violation `json:"violations"`
	LoadError  string      `json:"load_error,omitempty"`
}

type StackStatus struct {
	Name string `json:"name"`
	Status
}

type ServerOverview struct {
	Ceiling []string      `json:"ceiling"`
	Stacks  []StackStatus `json:"stacks"`
}
