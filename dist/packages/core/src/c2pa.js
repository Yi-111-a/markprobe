import { safeJsonParse, truncate } from "./utils.js";
export async function analyzeC2pa(input) {
    const fallback = inspectContainerSignals(Buffer.from(input.buffer));
    try {
        const sdk = await import("@contentauth/c2pa-node");
        const Reader = sdk.Reader;
        if (!Reader?.fromAsset)
            throw new Error("Reader.fromAsset is not exposed by the installed C2PA SDK");
        const asset = input.path
            ? { path: input.path }
            : { buffer: Buffer.from(input.buffer), mimeType: input.mime };
        const settings = {
            verify: {
                verify_after_reading: true,
                verify_trust: true,
                remote_manifest_fetch: Boolean(input.allowRemoteManifests),
                ocsp_fetch: false
            }
        };
        const reader = await Reader.fromAsset(asset, settings);
        if (!reader) {
            return {
                available: true,
                evidence: {
                    id: "c2pa.content-credentials",
                    method: "c2pa",
                    evidenceClass: "cryptographic",
                    status: "not_detected",
                    title: "No C2PA Content Credential found",
                    explanation: "The official C2PA reader did not return a manifest reader for this asset. This does not prove human authorship.",
                    limitations: [
                        "A missing C2PA manifest does not prove that an asset was created by a human.",
                        "Some provenance may be stored separately or may have been removed during processing."
                    ],
                    sourceReference: "https://opensource.contentauthenticity.org/docs/node-landing/",
                    raw: { manifestPresent: false, containerSignals: fallback }
                }
            };
        }
        try {
            const jsonValue = typeof reader.json === "function" ? reader.json() : null;
            const manifestStore = safeJsonParse(jsonValue) ?? jsonValue ?? null;
            const active = typeof reader.getActive === "function" ? reader.getActive() : null;
            const embedded = typeof reader.isEmbedded === "function" ? Boolean(reader.isEmbedded()) : undefined;
            const remoteUrl = typeof reader.remoteUrl === "function" ? reader.remoteUrl() : undefined;
            const combined = { manifestStore, active };
            const rawText = JSON.stringify(combined);
            const statusStrings = collectStatusStrings(combined);
            const validationErrors = statusStrings.filter(isValidationFailure);
            const trustWarnings = statusStrings.filter((status) => /untrusted|unknown.*credential|credential.*unknown/i.test(status));
            const aiSignals = collectAiSignals(combined);
            const manifestPresent = Boolean(active) || hasManifestShape(manifestStore) || fallback.present;
            const invalid = validationErrors.length > 0;
            const signatureStatus = inferSignatureStatus(statusStrings, invalid);
            const assetBindingStatus = inferBindingStatus(statusStrings, invalid);
            const status = !manifestPresent ? "not_detected" : invalid ? "invalid" : "valid";
            const title = !manifestPresent
                ? "No C2PA Content Credential found"
                : invalid
                    ? "C2PA provenance validation failed"
                    : aiSignals.length > 0
                        ? "Valid C2PA provenance with AI source signal"
                        : "Valid C2PA provenance found";
            return {
                available: true,
                manifestStore,
                evidence: {
                    id: "c2pa.content-credentials",
                    method: "c2pa",
                    evidenceClass: "cryptographic",
                    status,
                    title,
                    explanation: !manifestPresent
                        ? "The official C2PA reader did not return an active manifest for this asset. This does not prove human authorship."
                        : invalid
                            ? `A C2PA manifest was present, but validation produced ${validationErrors.length} failure signal${validationErrors.length === 1 ? "" : "s"}.`
                            : aiSignals.length > 0
                                ? "The official C2PA reader validated the asset and found a digital-source or action signal associated with algorithmically generated media."
                                : "The official C2PA reader validated provenance information. No supported AI source assertion was identified by MarkProbe's normalizer.",
                    limitations: [
                        "A missing C2PA manifest does not prove that an asset was created by a human.",
                        "A cryptographically valid signature and a recognized signer are separate properties.",
                        "The raw manifest should be reviewed when a decision has legal or evidentiary consequences."
                    ],
                    detectorVersion: readPackageVersion(sdk),
                    sourceReference: "https://opensource.contentauthenticity.org/docs/sdk-repos/c2pa-js/packages/c2pa-node/",
                    raw: {
                        manifestPresent,
                        embedded,
                        remoteUrl,
                        signatureStatus,
                        assetBindingStatus,
                        signerTrust: trustWarnings.length > 0 ? "unrecognized_or_untrusted" : manifestPresent ? "no_trust_warning_observed" : "unknown",
                        aiSignals,
                        validationErrors,
                        statusStrings: statusStrings.slice(0, 200),
                        containerSignals: fallback,
                        active,
                        manifestStore
                    }
                }
            };
        }
        finally {
            if (typeof reader?.free === "function")
                await reader.free();
        }
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const isMissing = /Cannot find package|ERR_MODULE_NOT_FOUND|not exposed/i.test(message);
        return {
            available: false,
            evidence: {
                id: "c2pa.content-credentials",
                method: "c2pa",
                evidenceClass: "cryptographic",
                status: fallback.present ? "detected" : isMissing ? "unavailable" : "error",
                title: fallback.present
                    ? "C2PA container signal found; cryptographic verification unavailable"
                    : isMissing
                        ? "C2PA verifier is not installed"
                        : "C2PA verifier could not inspect this asset",
                explanation: fallback.present
                    ? "The file contains byte-level C2PA/JUMBF markers, but the official verifier was unavailable. MarkProbe therefore reports only a weak container signal and does not claim that the credential is valid."
                    : isMissing
                        ? "Install the optional @contentauth/c2pa-node package to perform official C2PA reading and validation."
                        : `The C2PA adapter returned an error: ${truncate(message, 500)}`,
                limitations: [
                    "Byte-string markers are not cryptographic validation.",
                    "A missing or unavailable verifier must never be converted into a negative authorship conclusion.",
                    "Install the official C2PA Node.js SDK for full validation."
                ],
                sourceReference: "https://opensource.contentauthenticity.org/docs/sdk-repos/c2pa-js/packages/c2pa-node/",
                raw: { adapterError: message, containerSignals: fallback }
            }
        };
    }
}
function inspectContainerSignals(buffer) {
    const markers = ["c2pa", "jumb", "jumd", "contentauth", "Content Credentials", "trainedAlgorithmicMedia"];
    const offsets = [];
    const searchable = buffer.toString("latin1");
    for (const marker of markers) {
        let cursor = 0;
        while (cursor < searchable.length && offsets.length < 100) {
            const found = searchable.indexOf(marker, cursor);
            if (found < 0)
                break;
            offsets.push({ marker, offset: found });
            cursor = found + marker.length;
        }
    }
    return {
        present: offsets.some(({ marker }) => marker === "c2pa" || marker === "jumb" || marker === "jumd"),
        strings: [...new Set(offsets.map((item) => item.marker))],
        offsets
    };
}
function collectStatusStrings(value) {
    const output = [];
    const visit = (item, key = "") => {
        if (Array.isArray(item)) {
            item.forEach((child) => visit(child, key));
            return;
        }
        if (item && typeof item === "object") {
            for (const [childKey, child] of Object.entries(item))
                visit(child, childKey);
            return;
        }
        if (typeof item === "string" && /status|code|error|failure|validation|trust/i.test(key))
            output.push(item);
    };
    visit(value);
    return [...new Set(output.map((item) => item.trim()).filter(Boolean))];
}
function isValidationFailure(status) {
    if (/untrusted|unknown.*credential|credential.*unknown/i.test(status))
        return false;
    return /(^|[._\s-])(invalid|mismatch|failure|failed|error|tampered|corrupt)([._\s-]|$)/i.test(status);
}
function inferSignatureStatus(statuses, invalid) {
    const signature = statuses.filter((status) => /signature|claimSignature|credential/i.test(status));
    if (signature.some(isValidationFailure))
        return "invalid";
    if (signature.some((status) => /valid|success|trusted/i.test(status)))
        return "valid";
    return invalid ? "unknown_due_to_validation_failure" : "no_failure_observed";
}
function inferBindingStatus(statuses, invalid) {
    const binding = statuses.filter((status) => /hash|binding|dataHash|bmffHash|boxHash/i.test(status));
    if (binding.some(isValidationFailure))
        return "invalid";
    if (binding.some((status) => /valid|success|match/i.test(status)))
        return "valid";
    return invalid ? "unknown_due_to_validation_failure" : "no_failure_observed";
}
function hasManifestShape(value) {
    if (!value || typeof value !== "object")
        return false;
    const object = value;
    return Boolean(object.active_manifest || object.manifests || object.manifest_store || object.validation_status);
}
function collectAiSignals(value) {
    const text = JSON.stringify(value ?? {}).toLowerCase();
    const patterns = [
        ["trainedAlgorithmicMedia", /trainedalgorithmicmedia/],
        ["algorithmicallyEnhanced", /algorithmicallyenhanced/],
        ["compositeWithTrainedAlgorithmicMedia", /compositewithtrainedalgorithmicmedia/],
        ["generative AI action", /generative[_\s-]?ai|ai[_\s-]?generated/],
        ["digital source type", /digitalsourcetype[^\n]{0,160}(trained|algorithmic)/]
    ];
    return patterns.flatMap(([label, regex]) => regex.test(text) ? [label] : []);
}
function readPackageVersion(sdk) {
    for (const key of ["version", "VERSION", "packageVersion"]) {
        if (typeof sdk[key] === "string")
            return sdk[key];
    }
    return undefined;
}
