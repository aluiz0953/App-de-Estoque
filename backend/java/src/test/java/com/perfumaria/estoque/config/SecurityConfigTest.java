package com.perfumaria.estoque.config;

import com.perfumaria.estoque.controller.LinhaController;
import com.perfumaria.estoque.controller.MarcaController;
import com.perfumaria.estoque.controller.ProdutoController;
import com.perfumaria.estoque.repository.AuditLogRepository;
import com.perfumaria.estoque.repository.LinhaRepository;
import com.perfumaria.estoque.repository.MarcaRepository;
import com.perfumaria.estoque.repository.ProdutoRepository;
import com.perfumaria.estoque.repository.UsuarioRepository;
import com.perfumaria.estoque.service.ProfitMarginService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Who can read and who can change the catalog. Repositories are mocked, no database needed. */
@WebMvcTest({ProdutoController.class, MarcaController.class, LinhaController.class})
@Import(SecurityConfig.class)
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private ProdutoRepository produtoRepository;
    @MockitoBean private MarcaRepository marcaRepository;
    @MockitoBean private LinhaRepository linhaRepository;
    @MockitoBean private UsuarioRepository usuarioRepository;
    @MockitoBean private AuditLogRepository auditLogRepository;
    @MockitoBean private ProfitMarginService profitMarginService;
    @MockitoBean private UserDetailsService userDetailsService;

    @ParameterizedTest
    @ValueSource(strings = {"/api/produtos", "/api/marcas", "/api/linhas"})
    void operatorCanReadTheCatalog(String path) throws Exception {
        mockMvc.perform(get(path).with(user("operador").roles("OPERATOR"))).andExpect(status().isOk());
    }

    @ParameterizedTest
    @CsvSource({
        "POST, /api/produtos", "PUT, /api/produtos/1", "PUT, /api/produtos/1/archive", "DELETE, /api/produtos/1",
        "POST, /api/marcas", "DELETE, /api/marcas/1", "POST, /api/linhas"
    })
    void operatorCannotChangeTheCatalog(String method, String path) throws Exception {
        mockMvc.perform(request(HttpMethod.valueOf(method), path).with(user("operador").roles("OPERATOR")))
                .andExpect(status().isForbidden());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/produtos", "/api/marcas", "/api/linhas"})
    void auditorCannotReadTheCatalog(String path) throws Exception {
        mockMvc.perform(get(path).with(user("auditor").roles("AUDITOR"))).andExpect(status().isForbidden());
    }
}
