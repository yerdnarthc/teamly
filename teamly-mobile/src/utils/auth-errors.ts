export type LoginFieldErrors = {
  username?: string;
  password?: string;
};

type ErrorResponseLike = {
  status?: number;
  data?: Record<string, unknown> | string | null;
};

type ErrorLike = {
  code?: string;
  response?: ErrorResponseLike;
};

function firstString(value: unknown): string | undefined {
  if (Array.isArray(value) && value.length > 0) {
    const first = String(value[0]).trim();
    return first || undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed || undefined;
  }
  return undefined;
}

export function resolveLoginError(err: unknown): {
  formError: string | null;
  fieldErrors: LoginFieldErrors;
} {
  const errorLike = (err ?? {}) as ErrorLike;
  const response = errorLike.response;

  if (!response) {
    if (errorLike.code === "ECONNABORTED") {
      return {
        formError: "Sign-in timed out. Check your connection and try again.",
        fieldErrors: {},
      };
    }
    return {
      formError:
        "Unable to reach the server. Check your connection and try again.",
      fieldErrors: {},
    };
  }

  const status = response.status;
  const rawData = response.data;
  const data =
    rawData && typeof rawData === "object"
      ? (rawData as Record<string, unknown>)
      : undefined;
  const detail =
    typeof rawData === "string"
      ? firstString(rawData)
      : firstString(data?.detail);

  if (status === 400) {
    const fieldErrors: LoginFieldErrors = {};
    const usernameErr = firstString(data?.username);
    const passwordErr = firstString(data?.password);
    if (usernameErr) fieldErrors.username = usernameErr;
    if (passwordErr) fieldErrors.password = passwordErr;

    const banner = firstString(data?.non_field_errors) ?? detail;
    return {
      formError:
        banner ??
        (Object.keys(fieldErrors).length === 0
          ? "Please check your username and password and try again."
          : null),
      fieldErrors,
    };
  }

  if (status === 401) {
    return {
      formError:
        "Incorrect username or password. Double-check your credentials or reset your password.",
      fieldErrors: {},
    };
  }

  if (status === 403) {
    return {
      formError:
        detail ??
        "Access denied. Your account may be inactive — contact support if this continues.",
      fieldErrors: {},
    };
  }

  if (status === 429) {
    return {
      formError:
        "Too many sign-in attempts. Please wait a moment and try again.",
      fieldErrors: {},
    };
  }

  if (typeof status === "number" && status >= 500) {
    return {
      formError:
        "Teamly is having trouble right now. Please try again in a moment.",
      fieldErrors: {},
    };
  }

  return {
    formError: detail ?? "Unable to sign in right now. Please try again.",
    fieldErrors: {},
  };
}
