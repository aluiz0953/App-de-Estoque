package com.perfumaria.estoque.repository;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AssignableTypeFilter;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.core.support.AbstractRepositoryMetadata;
import org.springframework.data.rest.core.mapping.RepositoryDetectionStrategy.RepositoryDetectionStrategies;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

/** Plain unit test: no Spring context, no database. */
class RepositoryExposureTest {

    /**
     * Spring Data REST publishes a repository at the root path, outside the /api/** role rules,
     * unless it is marked with @RepositoryRestResource(exported = false).
     */
    @Test
    void noRepositoryIsPublishedBySpringDataRest() {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false) {
            @Override
            protected boolean isCandidateComponent(AnnotatedBeanDefinition definition) {
                return definition.getMetadata().isInterface();
            }
        };
        scanner.addIncludeFilter(new AssignableTypeFilter(Repository.class));
        List<String> repositories = scanner.findCandidateComponents("com.perfumaria.estoque").stream()
                .map(BeanDefinition::getBeanClassName).sorted().toList();
        assertFalse(repositories.isEmpty());

        List<String> published = repositories.stream().filter(RepositoryExposureTest::isPublished).toList();

        assertEquals(List.of(), published);
    }

    private static boolean isPublished(String repository) {
        try {
            return RepositoryDetectionStrategies.DEFAULT.isExported(
                    AbstractRepositoryMetadata.getMetadata(Class.forName(repository)));
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException(e);
        }
    }
}
