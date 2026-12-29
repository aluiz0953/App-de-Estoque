package com.perfumaria.estoque.config;

import com.perfumaria.estoque.controller.ProdutoController;
import com.perfumaria.estoque.model.Produto;
import com.perfumaria.estoque.repository.AuditLogRepository;
import com.perfumaria.estoque.repository.ProdutoRepository;
import com.perfumaria.estoque.repository.UsuarioRepository;
import com.perfumaria.estoque.service.ProfitMarginService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.Optional;

import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Cost price and margin are never served without a login. Repositories are mocked, no database needed. */
@WebMvcTest(ProdutoController.class)
@Import(SecurityConfig.class)
class ProdutoCustoAccessTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean private ProdutoRepository produtoRepository;
    @MockitoBean private UsuarioRepository usuarioRepository;
    @MockitoBean private AuditLogRepository auditLogRepository;
    @MockitoBean private ProfitMarginService profitMarginService;
    @MockitoBean private UserDetailsService userDetailsService;

    @BeforeEach
    void setUp() {
        Produto produto = new Produto();
        produto.setId(1L);
        produto.setSku("SKU-1");
        produto.setPrecoCusto(new BigDecimal("50.00"));
        produto.setPrecoVenda(new BigDecimal("100.00"));
        when(produtoRepository.findBySku("SKU-1")).thenReturn(Optional.of(produto));
        when(produtoRepository.findById(1L)).thenReturn(Optional.of(produto));
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/produtos/sku/SKU-1", "/api/produtos/1/margem-lucro"})
    void anonymousIsRefused(String path) throws Exception {
        mockMvc.perform(get(path)).andExpect(status().isUnauthorized());
    }

    @ParameterizedTest
    @ValueSource(strings = {"/api/produtos/sku/SKU-1", "/api/produtos/1/margem-lucro"})
    void managerCanRead(String path) throws Exception {
        mockMvc.perform(get(path).with(user("gerente").roles("MANAGER"))).andExpect(status().isOk());
    }
}
