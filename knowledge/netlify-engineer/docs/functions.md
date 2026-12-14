Source: official Netlify CLI templates and source (npm netlify-cli 27.29.0: functions-templates/javascript/hello-world, dist/utils/dev.js); docs.netlify.com was blocked from the research environment.
Retrieved: 2026-12-14

# Netlify Functions

- Template signature (verbatim from the CLI's hello-world template): `export default (request, context) => { ... return new Response(...) }`. Its comment points to https://docs.netlify.com/functions/build/#code-your-function-2.
- Custom route: `export const config = { path: "/api/stock/:symbol" }`; route params arrive in `context.params`.
- Env vars: `Netlify.env.get("NAME")` inside functions (`process.env.NAME` also works on Node). Mark secrets "Contains secret values" in the Netlify UI.
- Time limits, from the CLI source: `SYNCHRONOUS_FUNCTION_TIMEOUT = 30` and `BACKGROUND_FUNCTION_TIMEOUT = 900` (seconds). The guide this project follows reports 60 s in production; **design for < 25 s**.
- **To verify on docs.netlify.com:** production timeout per plan, whether background functions are on the Free plan.
