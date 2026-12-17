import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.common.Json;
import com.github.tomakehurst.wiremock.extension.Parameters;
import com.github.tomakehurst.wiremock.extension.ResponseDefinitionTransformerV2;
import com.github.tomakehurst.wiremock.http.Request;
import com.github.tomakehurst.wiremock.http.ResponseDefinition;
import com.github.tomakehurst.wiremock.matching.MatchResult;
import com.github.tomakehurst.wiremock.matching.RequestMatcherExtension;
import com.github.tomakehurst.wiremock.stubbing.ServeEvent;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Cross-field checks which independent WireMock patterns cannot express.
public final class CuiContracts extends RequestMatcherExtension {
    @Override public String getName() { return "cui-contract"; }

    @Override public MatchResult match(Request request, Parameters parameters) {
        try {
            String path = request.getUrl().split("[?]", 2)[0];
            if (path.equals("/cases/documents") && request.isMultipart()) {
                Set<String> missing = new HashSet<>(Set.of("classification", "caseTypeId", "jurisdictionId", "files"));
                for (Request.Part part : request.getParts()) {
                    // Keep this upload as the closest near miss. Rendering a state-matcher
                    // diff for duplicate multipart names throws in WireMock 3.13.2.
                    if (!missing.remove(part.getName())) return MatchResult.partialMatch(1.0 / request.getParts().size());
                }
                return MatchResult.of(missing.isEmpty());
            }
            if (path.equals("/service-request")) {
                Map<?, ?> body = Json.read(request.getBodyAsString(), Map.class);
                Map<?, ?> fee = (Map<?, ?>) ((List<?>) body.get("fees")).get(0);
                java.net.URI callback = java.net.URI.create((String) body.get("call_back_url"));
                if (callback.getHost() == null || callback.getRawUserInfo() != null
                        || callback.getRawQuery() != null || callback.getRawFragment() != null
                        || callback.getPort() == 0 || callback.getPort() > 65535
                        || callback.getRawAuthority().endsWith(":") || callback.getRawAuthority().matches(".*:0[0-9]+$")
                        || !Set.of("http", "https").contains(callback.getScheme())
                        || !Set.of("/service-request-update", "/service-request-update-claim-issued").contains(callback.getRawPath())) {
                    return MatchResult.of(false);
                }
                String reference = (String) body.get("case_reference");
                boolean application = Set.of("FEE0442", "FEE0445", "FEE0448", "FEE0459", "FEE0447").contains(fee.get("code"));
                return MatchResult.of(application
                    ? body.get("ccd_case_number").equals(reference)
                    : reference.matches("(?i)[0-9]{3}[A-Z]{2}[0-9]{3}"));
            }
        } catch (RuntimeException invalidBody) {
            // WireMock also evaluates matchers on malformed requests for near misses.
        }
        return MatchResult.of(false);
    }

    // The state matcher validates every issued ID/token first. Only a selected
    // response may claim ownership. Checking and assigning the whole batch
    // under one lock also keeps losing requests from claiming a partial batch.
    public static final class Owners implements ResponseDefinitionTransformerV2 {
        private final Map<String, String> owners = new HashMap<>();

        @Override public String getName() { return "cui-document-owners"; }
        @Override public boolean applyGlobally() { return false; }

        @Override public synchronized ResponseDefinition transform(ServeEvent event) {
            Map<?, ?> body = Json.read(event.getRequest().getBodyAsString(), Map.class);
            String owner = body.get("caseTypeId") + "/" + body.get("caseId");
            Set<String> ids = new HashSet<>();
            for (Object pair : (List<?>) body.get("documentHashTokens")) {
                String id = (String) ((Map<?, ?>) pair).get("id");
                if (!owner.equals(owners.getOrDefault(id, owner))) {
                    return new ResponseDefinitionBuilder().withStatus(409).build();
                }
                ids.add(id);
            }
            ids.forEach(id -> owners.put(id, owner));
            return event.getResponseDefinition();
        }
    }
}
