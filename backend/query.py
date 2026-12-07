from llm.medical_classifier import classify_medical_question
from retrieval.chroma_search import search_chroma
from retrieval.confidence import (
    group_by_disease,
    calculate_disease_scores,
    confidence_level,
    get_top_disease,
    is_clear_winner,
)
from retrieval.rare_disease_detector import is_rare_disease_source
from retrieval.medline_client import search_medline_plus
from llm.knowledge_relevance import check_knowledge_relevance
from llm.medical_answer_generator import generate_medical_answer, get_winning_citation
from llm.followup_llm import generate_followup_question
from session.session_manager import MedicalSession

MAX_FOLLOWUPS = 5


def build_search_query(original_question, conversation_history):
    query = original_question
    if conversation_history:
        query += "\nAdditional information:"
        for item in conversation_history:
            question = item.get("question", "")
            answer = item.get("answer", "")
            query += "\n" + question + " " + answer
    return query


def is_medication_request(text):
    return any(
        k in text.lower().strip()
        for k in [
            "medicine",
            "medication",
            "drug",
            "drugs",
            "tablet",
            "tablets",
            "pill",
            "pills",
            "capsule",
            "capsules",
            "syrup",
            "prescription",
            "prescribe",
            "dosage",
            "dose",
            "what medicine",
            "which medicine",
            "what drug",
            "which drug",
            "what tablet",
            "which tablet",
            "what pill",
            "which pill",
            "what should i take",
            "what can i take",
            "what to take",
        ]
    )


def is_informational_question(text):

    text = text.lower().strip()

    informational_patterns = [
        "what is ",
        "what are ",
        "tell me about ",
        "how is ",
        "how are ",
        "what causes ",
        "what are the symptoms of ",
        "what is the treatment for ",
        "how is it treated",
    ]

    return any(text.startswith(pattern) for pattern in informational_patterns)


def process_session_message(session, user_message, is_first_message=False):
    # INITIALIZE / UPDATE CONVERSATION STATE

    if is_first_message:
        session.original_question = user_message
    else:
        # The user is answering the follow-up question
        # that was previously sent to them.
        if session.pending_followup_question:
            session.add_followup(session.pending_followup_question, user_message)

            session.pending_followup_question = None

    original_question = session.original_question

    conversation_history = session.get_history()

    known_symptoms = session.known_information

    followup_count = session.followup_count

    # STEP 1: MEDICAL QUESTION CHECK

    if is_first_message:
        medical_status = classify_medical_question(original_question)

        print("\n===================================")
        print("MEDICAL CLASSIFICATION")
        print("===================================")
        print(medical_status)

        if medical_status == "NOT_MEDICAL":
            print("\n===================================")
            print("FINAL RESULT")
            print("===================================")
            print("Status: REJECT")
            print("Reason: The question is not related to human health.")

            session.completed = True

            return {"status": "REJECT", "reason": "Non-medical question"}

    # BUILD CURRENT SEARCH QUERY

    current_question = session.build_search_query()

    print("\n===================================")
    print("CURRENT SEARCH QUERY")
    print("===================================")
    print(current_question)

    # STEP 2: SEARCH CHROMA

    print("\n===================================")
    print("CHROMA RETRIEVAL")
    print("===================================")

    retrieved_results = search_chroma(current_question, top_k=10)

    used_live_medline = False
    if not retrieved_results:
        retrieved_results = search_medline_plus(current_question, top_k=5)
        used_live_medline = bool(retrieved_results)

    if not retrieved_results:
        print("No relevant medical information found.")

        session.completed = True

        return {"status": "UNKNOWN", "reason": "No retrieval results"}

    # STEP 3: RARE DISEASE CHECK

    for result in retrieved_results:
        source = result["metadata"].get("source", "")

        if is_rare_disease_source(source):
            print("\n===================================")
            print("RARE DISEASE LIST DETECTED")
            print("===================================")
            print("The retrieved information comes from a rare disease list.")
            print("Final Result: I DON'T KNOW")

            session.completed = True

            return {"status": "UNKNOWN", "reason": "Rare disease list detected", "retrieved_results": retrieved_results}

    # STEP 4: KNOWLEDGE RELEVANCE

    print("\n===================================")
    print("KNOWLEDGE RELEVANCE")
    print("===================================")

    relevance = check_knowledge_relevance(current_question, retrieved_results)

    print(relevance)

    # Fallback to live NIH MedlinePlus if local PDFs were not sufficiently relevant
    if relevance == "NOT_RELEVANT" and not used_live_medline:
        medline_results = search_medline_plus(current_question, top_k=5)
        if medline_results:
            medline_relevance = check_knowledge_relevance(current_question, medline_results)
            if medline_relevance == "RELEVANT":
                retrieved_results = medline_results
                relevance = "RELEVANT"
                used_live_medline = True

    if relevance == "NOT_RELEVANT":
        print("\n===================================")
        print("FINAL RESULT")
        print("===================================")
        print("Status: UNKNOWN")
        print("Reason: Retrieved knowledge is not sufficiently relevant.")

        session.completed = True

        return {
            "status": "UNKNOWN",
            "reason": "Retrieved knowledge is not relevant",
            "retrieved_results": retrieved_results,
        }

    # STEP 5: GROUP BY DISEASE

    grouped_results = group_by_disease(retrieved_results)

    # STEP 6: CALCULATE DISEASE RANKING

    disease_scores = calculate_disease_scores(grouped_results)

    if not disease_scores:
        return {"status": "UNKNOWN", "reason": "No disease could be identified", "retrieved_results": retrieved_results}

    print("\n===================================")
    print("DISEASE SCORES")
    print("===================================")

    for disease in disease_scores:
        print(disease)

    # STEP 7: BEST DISEASE

    best_disease = disease_scores[0]

    best_disease_name = best_disease["disease"]

    print("\n===================================")
    print("BEST DISEASE MATCH")
    print("===================================")

    print("Disease:", best_disease_name)

    print("Chunk Count:", best_disease["chunk_count"])

    print("Average Distance:", best_disease["average_distance"])

    print("Best Distance:", best_disease["best_distance"])

    print("Frequency Score:", best_disease["frequency_score"])

    print("Distance Score:", best_disease["distance_score"])

    print("Ranking Score:", best_disease["ranking_score"])

    # STEP 8: CONFIDENCE

    confidence = confidence_level(disease_scores)

    top_disease = get_top_disease(disease_scores)

    clear_winner = is_clear_winner(disease_scores)

    print("\n===================================")
    print("CONFIDENCE")
    print("===================================")

    print("Confidence:", confidence)

    print("Top Disease:", top_disease)

    print("Clear Winner:", clear_winner)

    # STEP 9: CHECK WHETHER TO FOLLOW UP

    should_followup = (
        confidence in ["MEDIUM", "LOW"]
        and not clear_winner
        and followup_count < MAX_FOLLOWUPS
        and not is_informational_question(original_question)
    )

    if should_followup:
        print("\n===================================")
        print("FOLLOW-UP REQUIRED")
        print("===================================")

        # GET TOP CANDIDATE DISEASES

        candidate_diseases = disease_scores[:3]

        # SAVE CANDIDATE DISEASES

        session.update_candidates(candidate_diseases)

        # GENERATE FOLLOW-UP QUESTION

        followup_question = generate_followup_question(
            user_question=original_question,
            candidate_diseases=candidate_diseases,
            retrieved_chunks=retrieved_results,
            known_symptoms=known_symptoms,
            conversation_history=conversation_history,
        )

        if not followup_question:
            print("Could not generate follow-up question.")

            return {
                "status": confidence,
                "best_disease": best_disease_name,
                "clear_winner": clear_winner,
                "followup_count": followup_count,
                "conversation_history": conversation_history,
                "known_symptoms": known_symptoms,
                "current_search_query": current_question,
                "disease_scores": disease_scores,
                "retrieved_results": retrieved_results,
                "best_disease_chunks": grouped_results.get(best_disease_name, []),
            }

        print("Follow-up Question:", followup_question)

        # SAVE THE CURRENT PENDING FOLLOW-UP

        session.pending_followup_question = followup_question

        # PREVENT DUPLICATE FOLLOW-UP

        session.asked_questions.append(followup_question)

        print("\n===================================")

        print("FOLLOW-UP COUNT")

        print("===================================")

        print(followup_count, "/", MAX_FOLLOWUPS)

        # RETURN FOLLOW-UP TO FASTAPI

        return {
            "status": "FOLLOWUP_REQUIRED",
            "followup_question": followup_question,
            "followup_count": followup_count,
            "max_followups": MAX_FOLLOWUPS,
            "best_disease": best_disease_name,
            "confidence": confidence,
            "clear_winner": clear_winner,
            "candidate_diseases": candidate_diseases,
            "conversation_history": conversation_history,
        }

    # STEP 10: STOP FOLLOW-UP LOOP

    print("\n===================================")

    print("FOLLOW-UP PROCESS COMPLETE")

    print("===================================")

    print("Final Disease:", best_disease_name)

    print("Final Confidence:", confidence)

    # STEP 11: GET WINNING DISEASE CHUNKS

    best_disease_chunks = grouped_results.get(best_disease_name, [])

    print("\n===================================")

    print("WINNING DISEASE EVIDENCE")

    print("===================================")

    print("Disease:", best_disease_name)

    print("Chunks Used:", len(best_disease_chunks))

    # STEP 12: GENERATE FINAL MEDICAL ANSWER

    final_answer = generate_medical_answer(original_question, best_disease_name, best_disease_chunks)
    citation = get_winning_citation(best_disease_name, best_disease_chunks)
    knowledge_source = (
        "NIH MedlinePlus"
        if any((c.get("metadata") or {}).get("provider") == "NIH MedlinePlus" for c in best_disease_chunks)
        else "MeetDoc Clinical KB"
    )

    print("\n===================================")

    print("FINAL MEDICAL ANSWER")

    print("===================================")

    print(final_answer)

    # STEP 13: MARK SESSION COMPLETE

    session.completed = True

    # STEP 14: RETURN RESULTS

    return {
        "status": "FINAL",
        "best_disease": best_disease_name,
        "confidence": confidence,
        "clear_winner": clear_winner,
        "followup_count": followup_count,
        "conversation_history": conversation_history,
        "known_symptoms": known_symptoms,
        "current_search_query": current_question,
        "disease_scores": disease_scores,
        "retrieved_results": retrieved_results,
        "best_disease_chunks": best_disease_chunks,
        "final_answer": final_answer,
        "citation": citation or None,
        "knowledge_source": knowledge_source,
    }


# ORIGINAL TERMINAL TEST


def process_query(user_question):
    # INITIALIZE CONVERSATION STATE

    original_question = user_question

    conversation_history = []

    known_symptoms = {}

    followup_count = 0

    # STEP 1: MEDICAL QUESTION CHECK

    medical_status = classify_medical_question(original_question)

    print("\n===================================")
    print("MEDICAL CLASSIFICATION")
    print("===================================")

    print(medical_status)

    if medical_status == "NOT_MEDICAL":
        print("\n===================================")
        print("FINAL RESULT")
        print("===================================")

        print("Status: REJECT")

        print("Reason: The question is not related to human health.")

        session.completed = True

        return {"status": "REJECT", "reason": "Non-medical question"}

    # STEP 1.5: MEDICATION / PRESCRIPTION CHECK

    if is_first_message and is_medication_request(original_question):
        print("\n===================================")
        print("MEDICATION REQUEST DETECTED")
        print("===================================")
        print("Status: REJECT")

        session.completed = True

        return {"status": "REJECT", "reason": "MEDICATION_REQUEST"}

    # MAIN RETRIEVAL / RANKING LOOP

    while True:
        # BUILD CURRENT SEARCH QUERY

        current_question = build_search_query(original_question, conversation_history)

        print("\n===================================")
        print("CURRENT SEARCH QUERY")
        print("===================================")

        print(current_question)

        # STEP 2: SEARCH CHROMA

        print("\n===================================")
        print("CHROMA RETRIEVAL")
        print("===================================")

        retrieved_results = search_chroma(current_question, top_k=10)

        if not retrieved_results:
            print("No relevant medical information found.")

            session.completed = True

            return {"status": "UNKNOWN", "reason": "No retrieval results"}

        # STEP 3: RARE DISEASE CHECK

        for result in retrieved_results:
            source = result["metadata"].get("source", "")

            if is_rare_disease_source(source):
                print("\n===================================")

                print("RARE DISEASE LIST DETECTED")

                print("===================================")

                print("The retrieved information comes from a rare disease list.")

                print("Final Result: I DON'T KNOW")

                session.completed = True

                return {
                    "status": "UNKNOWN",
                    "reason": "Rare disease list detected",
                    "retrieved_results": retrieved_results,
                }

        # STEP 4: KNOWLEDGE RELEVANCE

        print("\n===================================")
        print("KNOWLEDGE RELEVANCE")
        print("===================================")

        relevance = check_knowledge_relevance(current_question, retrieved_results)

        print(relevance)

        if relevance == "NOT_RELEVANT":
            print("\n===================================")

            print("FINAL RESULT")

            print("===================================")

            print("Status: UNKNOWN")

            print("Reason: Retrieved knowledge is not sufficiently relevant.")

            session.completed = True

            return {
                "status": "UNKNOWN",
                "reason": "Retrieved knowledge is not relevant",
                "retrieved_results": retrieved_results,
            }

        # STEP 5: GROUP BY DISEASE

        grouped_results = group_by_disease(retrieved_results)

        # STEP 6: CALCULATE DISEASE RANKING

        disease_scores = calculate_disease_scores(grouped_results)

        if not disease_scores:
            return {
                "status": "UNKNOWN",
                "reason": "No disease could be identified",
                "retrieved_results": retrieved_results,
            }

        print("\n===================================")
        print("DISEASE SCORES")
        print("===================================")

        for disease in disease_scores:
            print(disease)

        # STEP 7: BEST DISEASE

        best_disease = disease_scores[0]

        best_disease_name = best_disease["disease"]

        print("\n===================================")
        print("BEST DISEASE MATCH")
        print("===================================")

        print("Disease:", best_disease_name)

        print("Chunk Count:", best_disease["chunk_count"])

        print("Average Distance:", best_disease["average_distance"])

        print("Best Distance:", best_disease["best_distance"])

        print("Frequency Score:", best_disease["frequency_score"])

        print("Distance Score:", best_disease["distance_score"])

        print("Ranking Score:", best_disease["ranking_score"])

        # STEP 8: CONFIDENCE

        confidence = confidence_level(disease_scores)

        top_disease = get_top_disease(disease_scores)

        clear_winner = is_clear_winner(disease_scores)

        print("\n===================================")
        print("CONFIDENCE")
        print("===================================")

        print("Confidence:", confidence)

        print("Top Disease:", top_disease)

        print("Clear Winner:", clear_winner)

        # STEP 9: CHECK WHETHER TO FOLLOW UP

        should_followup = (
            confidence in ["MEDIUM", "LOW"]
            and not clear_winner
            and followup_count < MAX_FOLLOWUPS
            and not is_informational_question(original_question)
        )

        if should_followup:
            print("\n===================================")

            print("FOLLOW-UP REQUIRED")

            print("===================================")

            # GET TOP CANDIDATE DISEASES

            candidate_diseases = disease_scores[:3]

            # GENERATE FOLLOW-UP QUESTION

            followup_question = generate_followup_question(
                user_question=original_question,
                candidate_diseases=candidate_diseases,
                retrieved_chunks=retrieved_results,
                known_symptoms=known_symptoms,
                conversation_history=conversation_history,
            )

            if not followup_question:
                print("Could not generate follow-up question.")

                break

            print("Follow-up Question:", followup_question)

            # GET USER ANSWER

            followup_answer = input("\nYour answer: ")

            # SAVE FULL CONVERSATION HISTORY

            conversation_history.append({"question": followup_question, "answer": followup_answer})

            followup_count += 1

            # SAVE KNOWN INFORMATION

            known_symptoms[followup_question] = followup_answer

            print("\n===================================")

            print("FOLLOW-UP COUNT")

            print("===================================")

            print(followup_count, "/", MAX_FOLLOWUPS)

            continue

        # STEP 10: STOP FOLLOW-UP LOOP

        print("\n===================================")

        print("FOLLOW-UP PROCESS COMPLETE")

        print("===================================")

        print("Final Disease:", best_disease_name)

        print("Final Confidence:", confidence)

        break

    # STEP 11: GET WINNING DISEASE CHUNKS

    best_disease_chunks = grouped_results.get(best_disease_name, [])

    print("\n===================================")

    print("WINNING DISEASE EVIDENCE")

    print("===================================")

    print("Disease:", best_disease_name)

    print("Chunks Used:", len(best_disease_chunks))

    # STEP 12: GENERATE FINAL MEDICAL ANSWER

    final_answer = generate_medical_answer(original_question, best_disease_name, best_disease_chunks)

    print("\n===================================")

    print("FINAL MEDICAL ANSWER")

    print("===================================")

    print(final_answer)

    # STEP 13: RETURN RESULTS

    return {
        "status": confidence,
        "best_disease": best_disease_name,
        "clear_winner": clear_winner,
        "followup_count": followup_count,
        "conversation_history": conversation_history,
        "known_symptoms": known_symptoms,
        "current_search_query": current_question,
        "disease_scores": disease_scores,
        "retrieved_results": retrieved_results,
        "best_disease_chunks": best_disease_chunks,
        "final_answer": final_answer,
    }


# TEST

if __name__ == "__main__":
    question = input("\nAsk a medical question: ")

    result = process_query(question)

    print("\n===================================")

    print("PROCESS COMPLETE")

    print("===================================")

    print("Final Status:", result["status"])
