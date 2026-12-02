package compose

import "strings"

func NormalizeRegistryURL(registryURL string) string {
	registryURL = strings.TrimPrefix(registryURL, "https://")
	registryURL = strings.TrimPrefix(registryURL, "http://")

	registryURL = strings.TrimSuffix(registryURL, "/")

	return strings.ToLower(registryURL)
}
