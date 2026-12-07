import os

# Determine Chroma database location
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CHROMA = os.path.join(BASE_DIR, "chroma_db")
if not os.path.exists(DEFAULT_CHROMA):
    parent_chroma = os.path.abspath(os.path.join(BASE_DIR, "..", "chroma_db"))
    if os.path.exists(parent_chroma):
        DEFAULT_CHROMA = parent_chroma

CHROMA_PATH = os.getenv("CHROMA_PATH", DEFAULT_CHROMA)


# Embedding model must be the SAME one used during ingestion
def get_embedding_model():
    from langchain_community.embeddings import HuggingFaceEmbeddings

    return HuggingFaceEmbeddings(
        model_name="sentence-transformers/all-MiniLM-L6-v2"
    )


def load_vector_database():
    from langchain_chroma import Chroma

    embeddings = get_embedding_model()

    db = Chroma(
        persist_directory=CHROMA_PATH,
        embedding_function=embeddings
    )

    return db



def search_chroma(query, top_k=25):

    db = load_vector_database()


    results = db.similarity_search_with_score(
        query,
        k=top_k
    )


    formatted_results = []


    for document, distance in results:

        formatted_results.append({

            "content": document.page_content,

            "metadata": document.metadata,

            "distance": distance

        })


    return formatted_results
