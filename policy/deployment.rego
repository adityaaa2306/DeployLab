package main
import rego.v1

deny contains msg if {
 input.kind == "Deployment"
 not input.spec.template.spec.automountServiceAccountToken == false
 msg := sprintf("%s must disable API token mounting", [input.metadata.name])
}

deny contains msg if {
 input.kind == "Deployment"
 some c in input.spec.template.spec.containers
 endswith(c.image, ":latest")
 msg := sprintf("%s uses a mutable latest tag", [c.name])
}
