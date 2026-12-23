import os
from collections import defaultdict


MIN_SIMILARITY_MAX_DISTANCE = 0.85
OUT_OF_KB_DISTANCE = 1.05


def group_by_disease(results):

    diseases = defaultdict(list)

    for result in results:

        source = result["metadata"].get(
            "source",
            ""
        )

        disease = os.path.splitext(
            os.path.basename(source)
        )[0]

        diseases[disease].append(result)

    return diseases


def calculate_disease_scores(grouped_results):

    scores = []

    total_chunks = sum(
        len(chunks)
        for chunks in grouped_results.values()
    )

    if total_chunks == 0:
        return scores

    for disease, chunks in grouped_results.items():

        chunk_count = len(chunks)

        avg_distance = sum(
            chunk["distance"]
            for chunk in chunks
        ) / chunk_count

        best_distance = min(
            chunk["distance"]
            for chunk in chunks
        )

        frequency_score = (
            chunk_count / total_chunks
        )

        distance_score = 1 / (
            1 + avg_distance
        )

        ranking_score = (
            0.60 * frequency_score
            +
            0.40 * distance_score
        )

        scores.append({

            "disease":
                disease,

            "chunk_count":
                chunk_count,

            "average_distance":
                avg_distance,

            "best_distance":
                best_distance,

            "frequency_score":
                frequency_score,

            "distance_score":
                distance_score,

            "ranking_score":
                ranking_score

        })

    scores.sort(
        key=lambda x: x["ranking_score"],
        reverse=True
    )

    for index, disease in enumerate(
        scores,
        start=1
    ):

        disease["rank"] = index

    return scores


def get_top_disease(disease_scores):

    if not disease_scores:
        return None

    return disease_scores[0]["disease"]


def get_top_candidates(
        disease_scores,
        number=3
):

    return disease_scores[:number]


def get_score_gap(disease_scores):

    if len(disease_scores) < 2:
        return 1.0

    return (
        disease_scores[0]["ranking_score"]
        -
        disease_scores[1]["ranking_score"]
    )


def is_clear_winner(disease_scores):
    if not disease_scores:
        return False

    best = disease_scores[0]
    if best["average_distance"] > MIN_SIMILARITY_MAX_DISTANCE:
        return False

    if len(disease_scores) == 1:
        return best["average_distance"] <= 0.80

    score_gap = get_score_gap(disease_scores)
    if (
        best["chunk_count"] >= 2
        and best["average_distance"] <= 0.85
        and score_gap >= 0.10
    ):
        return True

    return False


def is_out_of_kb_match(disease_scores):
    """Return True when top RAG candidates fall below minimum semantic similarity."""
    if not disease_scores:
        return True
    best = disease_scores[0]
    return best["best_distance"] > MIN_SIMILARITY_MAX_DISTANCE and best["average_distance"] > 0.90


def confidence_level(disease_scores):
    if not disease_scores:
        return "REJECT"

    best = disease_scores[0]
    score_gap = get_score_gap(disease_scores)
    best_distance = best["average_distance"]
    chunk_count = best["chunk_count"]

    if (
        best_distance <= 0.80
        and chunk_count >= 2
        and score_gap >= 0.10
    ):
        return "HIGH"

    if (
        best_distance <= MIN_SIMILARITY_MAX_DISTANCE
        and (chunk_count >= 2 or best["best_distance"] <= 0.65)
    ):
        return "MEDIUM"

    if best_distance <= OUT_OF_KB_DISTANCE:
        return "LOW"

    return "REJECT"


def needs_followup(
        confidence,
        disease_scores
):

    if confidence in [
        "REJECT",
        "HIGH"
    ]:

        return False

    if not disease_scores:
        return False

    return True