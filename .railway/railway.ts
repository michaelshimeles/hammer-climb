import { defineRailway, project, service } from "railway/iac";
// This repository manages only its own resources in the environment. Other
// repositories export their own partial name.
// See https://docs.railway.com/infrastructure-as-code#multi-repo-projects
export const partial = "hammer-climb";
export default defineRailway(() => {
  const hammerClimb = service("hammer-climb", {
    build: { buildEnvironment: "V3", builder: "DOCKERFILE" },
    healthcheck: "/healthz",
    healthcheckTimeout: 60,
    replicas: { "us-east4-eqdc4a": 1 },
  });

  return project("hammer-climb", {
    variables: { managed: false },
    resources: [hammerClimb],
  });
});
