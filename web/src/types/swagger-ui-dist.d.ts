declare module "swagger-ui-dist/swagger-ui.css";

declare module "swagger-ui-dist/swagger-ui-es-bundle" {
  interface SwaggerUIConfig {
    url?: string;
    domNode?: HTMLElement | null;
    deepLinking?: boolean;
    persistAuthorization?: boolean;
    tryItOutEnabled?: boolean;
    displayRequestDuration?: boolean;
    filter?: boolean;
    requestInterceptor?: (req: Record<string, unknown>) => Record<string, unknown>;
  }

  const SwaggerUIBundle: (config: SwaggerUIConfig) => unknown;
  export default SwaggerUIBundle;
}
