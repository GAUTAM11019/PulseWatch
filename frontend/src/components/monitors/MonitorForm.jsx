import { Input } from "../ui/input";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  AdvancedFields,
  advancedDraft,
  advancedPayload,
} from "../../AdvancedMonitor";
import { statusRequest } from "../../statusApi";
import { toast } from "sonner";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a monitor name."),
  url: z
    .url()
    .refine((v) => v.startsWith("https://"), "Use an HTTPS endpoint."),
  intervalSeconds: z.coerce.number(),
  showOnStatusPage: z.boolean(),
  publicName: z.string().max(60),
  webhookUrl: z
    .string()
    .trim()
    .refine(
      (v) =>
        !v ||
        /^https:\/\/(?:discordapp\.com|(?:ptb\.|canary\.)?discord\.com)\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/i.test(
          v,
        ),
      "Enter a valid HTTPS Discord webhook URL.",
    )
    .optional(),
});
export default function MonitorForm({ monitor, onSaved }) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    defaultValues: {
      name: monitor?.name || "",
      url: monitor?.url || "",
      intervalSeconds: monitor?.intervalSeconds || 60,
      showOnStatusPage: !!monitor?.showOnStatusPage,
      publicName: monitor?.publicName || "",
      webhookUrl: "",
    },
  });
  const [advanced, setAdvanced] = useState(advancedDraft);
  async function save(values) {
    const parsed = schema.safeParse(values);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        setError(issue.path[0], { message: issue.message });
      return;
    }
    try {
      const body = parsed.data;
      if (!body.webhookUrl) delete body.webhookUrl;
      if (!monitor) Object.assign(body, advancedPayload(advanced));
      const result = await statusRequest(
        monitor ? "monitors/" + monitor._id : "monitors",
        { method: monitor ? "PATCH" : "POST", body },
      );
      onSaved(result);
      toast.success(monitor ? "Monitor updated" : "Monitor added");
    } catch (e) {
      setError("root", { message: e.message });
    }
  }
  const field = (key, title, props = {}) => (
    <label>
      {title}
      <Input {...register(key)} {...props} aria-label={title} aria-invalid={!!errors[key]} aria-describedby={errors[key]?key+"-error":undefined} />
      {errors[key] && <small id={key+"-error"} role="alert">{errors[key].message}</small>}
    </label>
  );
  return (
    <form onSubmit={handleSubmit(save)} noValidate>
      <fieldset disabled={isSubmitting}>
        <legend>Basics</legend>
        {field("name", "Name", { placeholder: "Production API" })}
        {field("url", "Endpoint URL", {
          type: "url",
          placeholder: "https://api.example.com/health",
        })}
        <small>Use a public HTTPS endpoint.</small>
        <label>
          Check interval
          <select {...register("intervalSeconds")}>
            <option value="60">Every minute</option>
            <option value="300">Every 5 minutes</option>
            <option value="900">Every 15 minutes</option>
          </select>
        </label>
      </fieldset>
      {!monitor && (
        <fieldset>
          <legend>Alerts</legend>
          {field("webhookUrl", "Discord webhook (optional)", {
            type: "password",
            autoComplete: "off",
          })}
        </fieldset>
      )}
      <fieldset>
        <legend>Status page</legend>
        <label className="inline">
          <input type="checkbox" {...register("showOnStatusPage")} />
          Show on status page
        </label>
        {field("publicName", "Public display name", {
          maxLength: 60,
          placeholder: "Defaults to monitor name",
        })}
      </fieldset>
      {!monitor && (
        <details>
          <summary>Advanced</summary>
          <AdvancedFields draft={advanced} setDraft={setAdvanced} />
        </details>
      )}
      {errors.root && <p role="alert">{errors.root.message}</p>}
      <button disabled={isSubmitting} className="primary">
        {isSubmitting ? "Saving…" : monitor ? "Save changes" : "Add monitor"}
      </button>
    </form>
  );
}
